import {
  applyDecorators,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiHeader,
  ApiQuery,
  ApiConsumes,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ApiError } from '../../http/openapi.ts';
import { ApiProblem } from '../../http/problem.ts';
import { Backchannel } from './backchannel.ts';
import { LoginFlows } from './flows.ts';
import { Keycloak, type AuthorizationIntent } from './keycloak.ts';
import { LogoutRetry } from './logout-retry.ts';
import { browserCookie, csrfCookie, csrfFor, flowSeconds, sessionCookie } from './secrets.ts';
import { SessionStore } from './session-store.ts';

const authorizationBody = z.strictObject({ returnTo: z.string().min(1).max(2048).default('/') });
const querySchema = z.strictObject({
  code: z.string().min(1).max(4096),
  state: z.string().length(43),
  iss: z.string().max(2048).optional(),
  session_state: z.string().max(255).optional(),
});

function cookieOptions(
  secure: boolean,
  path: string,
  httpOnly = true,
): {
  secure: boolean;
  path: string;
  httpOnly: boolean;
  sameSite: 'lax';
} {
  return { secure, path, httpOnly, sameSite: 'lax' };
}

function StartAuthorization(intent: AuthorizationIntent): MethodDecorator {
  return applyDecorators(
    Post(intent),
    ApiHeader({ name: 'Origin', required: true }),
    ApiBody({
      required: false,
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          returnTo: {
            type: 'string',
            minLength: 1,
            maxLength: 2048,
            description: 'Internal application path.',
          },
        },
      },
    }),
    Header('Cache-Control', 'no-store'),
    HttpCode(200),
    ApiOkResponse({
      schema: {
        type: 'object',
        required: ['authorizationUrl'],
        properties: { authorizationUrl: { type: 'string', format: 'uri' } },
      },
    }),
    ApiError(400, 'INVALID_REQUEST for invalid input or BAD_RETURN for an unsafe return path.'),
    ApiError(403, 'Untrusted browser origin.'),
    ApiError(429, 'Request limit exceeded.'),
    ApiError(503, 'Identity provider unavailable.'),
  );
}

@Controller('auth')
@ApiTags('identity')
export class AuthController {
  constructor(
    @Inject(LoginFlows) private readonly flows: LoginFlows,
    @Inject(Keycloak) private readonly keycloak: Keycloak,
    @Inject(SessionStore) private readonly sessions: SessionStore,
    @Inject(LogoutRetry) private readonly retries: LogoutRetry,
  ) {}

  @StartAuthorization('login')
  login(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<{ authorizationUrl: string }> {
    return this.startAuthorization('login', body, request, reply);
  }

  @StartAuthorization('forgot-password')
  @ApiOperation({ summary: 'Open Keycloak sign-in to select Forgot password.' })
  forgotPassword(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<{ authorizationUrl: string }> {
    return this.startAuthorization('forgot-password', body, request, reply);
  }

  @StartAuthorization('register')
  register(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<{ authorizationUrl: string }> {
    return this.startAuthorization('register', body, request, reply);
  }

  private async startAuthorization(
    intent: AuthorizationIntent,
    body: unknown,
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<{ authorizationUrl: string }> {
    this.checkOrigin(request);
    const parsed = authorizationBody.safeParse(body === undefined ? {} : body);
    if (!parsed.success) throw new ApiProblem('INVALID_REQUEST');
    const flow = await this.flows.start(parsed.data.returnTo, intent);
    reply.setCookie(browserCookie, flow.browser, {
      ...cookieOptions(!this.keycloak.settings().localHttp, '/api/v1/auth/callback'),
      maxAge: flowSeconds,
    });
    return { authorizationUrl: flow.authorizationUrl };
  }

  @Get('callback')
  @ApiQuery({ name: 'code', type: String })
  @ApiQuery({ name: 'state', type: String })
  @ApiQuery({ name: 'iss', type: String, required: false })
  @ApiQuery({ name: 'session_state', type: String, required: false })
  @ApiResponse({
    status: 303,
    description: 'Redirects to the trusted application with session and CSRF cookies.',
  })
  @ApiError(400, 'Invalid or consumed authorization transaction.')
  @ApiError(403, 'Account locked.')
  @ApiError(429, 'Request limit exceeded.')
  @ApiError(503, 'Identity provider unavailable.')
  async callback(
    @Query() query: unknown,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const settings = this.keycloak.settings();
    const parsed = querySchema.safeParse(query);
    if (!parsed.success || (parsed.data.iss && parsed.data.iss !== settings.issuer))
      throw new ApiProblem('INVALID_STATE');
    const params = new URLSearchParams();
    for (const [name, value] of Object.entries(parsed.data)) {
      if (value !== undefined) params.set(name, value);
    }
    const flow = await this.flows.consume(parsed.data.state, request.cookies[browserCookie]);
    const profile = await this.keycloak.identity(params, {
      state: parsed.data.state,
      nonce: flow.nonce,
      verifier: flow.verifier,
    });
    const { token, maxAge } = await this.sessions.create(
      profile,
      settings,
      request.cookies[sessionCookie],
    );
    const secure = !settings.localHttp;
    reply.clearCookie(browserCookie, cookieOptions(secure, '/api/v1/auth/callback'));
    reply.setCookie(sessionCookie, token, { ...cookieOptions(secure, '/'), maxAge });
    reply.setCookie(csrfCookie, csrfFor(token), { ...cookieOptions(secure, '/', false), maxAge });
    void reply
      .header('Cache-Control', 'no-store')
      .header('Referrer-Policy', 'no-referrer')
      .status(303)
      .header('Location', new URL(flow.return_to, settings.webOrigin).href)
      .send();
  }

  @Post('logout')
  @ApiCookieAuth('session')
  @ApiHeader({ name: 'Origin', required: true })
  @ApiHeader({ name: 'X-CSRF-Token', required: true })
  @Header('Cache-Control', 'no-store')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Revokes the application session and clears cookies.' })
  @ApiError(403, 'Untrusted origin or missing CSRF proof.')
  @ApiError(429, 'Request limit exceeded.')
  async logout(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    this.checkOrigin(request);
    const secure = !this.keycloak.settings().localHttp;
    const job = await this.sessions.revoke(
      request.cookies[sessionCookie],
      request.headers['x-csrf-token'],
      request.id,
    );
    if (job) await this.retries.flush(job);
    reply.clearCookie(sessionCookie, cookieOptions(secure, '/'));
    reply.clearCookie(csrfCookie, cookieOptions(secure, '/', false));
  }

  private checkOrigin(request: FastifyRequest): void {
    if (request.headers.origin !== this.keycloak.settings().webOrigin)
      throw new ApiProblem('FORBIDDEN');
  }
}

@Controller('auth')
@ApiTags('identity')
export class BackchannelController {
  constructor(@Inject(Backchannel) private readonly backchannel: Backchannel) {}

  @Post('backchannel-logout')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  @ApiConsumes('application/x-www-form-urlencoded')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['logout_token'],
      additionalProperties: false,
      properties: { logout_token: { type: 'string', maxLength: 16384 } },
    },
  })
  @ApiOkResponse({ description: 'Revokes the related sessions.' })
  @ApiError(400, 'Invalid logout token.')
  @ApiError(429, 'Request limit exceeded.')
  async revoke(@Body() body: unknown, @Req() request: FastifyRequest): Promise<void> {
    if (
      request.headers['content-type']?.split(';')[0]?.trim() !== 'application/x-www-form-urlencoded'
    ) {
      throw new ApiProblem('INVALID_LOGOUT_TOKEN');
    }
    const parsed = z.strictObject({ logout_token: z.string().min(1).max(16_384) }).safeParse(body);
    if (!parsed.success) throw new ApiProblem('INVALID_LOGOUT_TOKEN');
    await this.backchannel.revoke(parsed.data.logout_token, request.id);
  }
}
