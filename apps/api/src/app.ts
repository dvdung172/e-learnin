import 'reflect-metadata';
import { VideoController } from './video/video.controller.ts';
import { Module, RequestMethod } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { APP_GUARD, NestFactory } from '@nestjs/core';
import { FastifyAdapter } from '@nestjs/platform-fastify';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import fastifyCookie from '@fastify/cookie';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Logger } from 'pino';
import { apiConfigToken } from './config.ts';
import type { ApiConfig } from './config.ts';
import { ApiDatabase } from './database.ts';
import { HealthController } from './health/health.controller.ts';
import { ProblemFilter } from './http/problem.ts';
import { ProfileController } from './identity/profile.controller.ts';
import { ProfileService } from './identity/profile.service.ts';
import { SessionReader } from './identity/session-reader.ts';
import { AuthController, BackchannelController } from './identity/auth/auth.controller.ts';
import { Backchannel } from './identity/auth/backchannel.ts';
import { LoginFlows } from './identity/auth/flows.ts';
import { Keycloak } from './identity/auth/keycloak.ts';
import { LogoutRetry } from './identity/auth/logout-retry.ts';
import { PasswordEvents } from './identity/auth/password-events.ts';
import { SessionStore } from './identity/auth/session-store.ts';
import { sessionCookie } from './identity/auth/secrets.ts';
import { SessionGuard } from './identity/session-guard.ts';
import { apiLoggerToken, createLogger } from './logger.ts';

const correlationPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Module({})
class ApiModule {
  static configure(config: ApiConfig, logger: Logger): DynamicModule {
    return {
      module: ApiModule,
      imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: config.rateLimit }])],
      controllers: [
        VideoController,
        HealthController,
        ProfileController,
        AuthController,
        BackchannelController,
      ],
      providers: [
        { provide: apiConfigToken, useValue: config },
        { provide: apiLoggerToken, useValue: logger },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        ApiDatabase,
        PasswordEvents,
        ProfileService,
        SessionReader,
        SessionGuard,
        Backchannel,
        LoginFlows,
        Keycloak,
        LogoutRetry,
        SessionStore,
      ],
    };
  }
}

function configureDocs(app: NestFastifyApplication): void {
  const options = new DocumentBuilder()
    .setTitle('E-Learning API')
    .setVersion('1.0')
    .addCookieAuth(sessionCookie, { type: 'apiKey', in: 'cookie' }, 'session')
    .build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, options), {
    raw: ['json'],
    jsonDocumentUrl: '/docs/openapi.json',
  });
}

function createAdapter(logger: Logger): FastifyAdapter {
  const adapter = new FastifyAdapter({
    bodyLimit: 64 * 1024,
    requestTimeout: 10_000,
    connectionTimeout: 10_000,
    trustProxy: false,
    requestIdHeader: false,
    genReqId(request: IncomingMessage) {
      const candidate = request.headers['x-correlation-id'];
      return typeof candidate === 'string' && correlationPattern.test(candidate)
        ? candidate
        : randomUUID();
    },
  });
  const server = adapter.getInstance();
  server.addHook('onRequest', (request, reply, done) => {
    reply.header('x-correlation-id', request.id);
    done();
  });
  server.addHook('onResponse', (request, reply, done) => {
    logger.info({
      event: 'http.response',
      correlationId: request.id,
      method: request.method,
      route: request.routeOptions.url,
      status: reply.statusCode,
      durationMs: reply.elapsedTime,
    });
    done();
  });
  return adapter;
}

export async function createApi(
  config: ApiConfig,
  logger = createLogger(config.logLevel),
): Promise<NestFastifyApplication> {
  const adapter = createAdapter(logger);
  const app = await NestFactory.create<NestFastifyApplication>(
    ApiModule.configure(config, logger),
    adapter,
    {
      logger: false,
      abortOnError: false,
    },
  );
  await app.register(fastifyCookie);
  app.enableCors({
    origin: config.origins,
    credentials: true,
    exposedHeaders: ['x-correlation-id', 'retry-after'],
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'OPTIONS'],
  });
  app.setGlobalPrefix('api/v1', {
    exclude: ['health/live', 'health/ready'].map((path) => ({ path, method: RequestMethod.ALL })),
  });
  app.useGlobalFilters(new ProblemFilter());
  if (config.docs) configureDocs(app);
  return app;
}
