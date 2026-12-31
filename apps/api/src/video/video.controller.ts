import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { completeBody, signBody, uploadBody, playBody, profile } from '@elearn/contracts';
import { Storage } from '@elearn/video';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { ApiDatabase } from '../database.ts';
import { apiConfigToken } from '../config.ts';
import type { ApiConfig } from '../config.ts';
import { ApiError } from '../http/openapi.ts';
import { ApiProblem } from '../http/problem.ts';
import { SessionGuard, RequireRoles } from '../identity/session-guard.ts';
import { sessionCookie, requireCsrf } from '../identity/auth/secrets.ts';
import type { Profile } from '../identity/session-reader.ts';
import { sign, startUpload, complete } from './upload.ts';
import { playback, status } from './playback.ts';

type Request = FastifyRequest & { profile: Profile };
function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const value = schema.safeParse(input);
  if (!value.success) throw new ApiProblem('INVALID_REQUEST');
  return value.data;
}
function key(req: Request): string {
  return parse(z.uuid(), req.headers['idempotency-key']);
}
function schema(body: z.ZodType): MethodDecorator {
  return ApiBody({
    schema: z
      .looseObject({ type: z.literal('object') })
      .parse(z.toJSONSchema(body, { target: 'openapi-3.0' })),
  });
}

@Controller()
@ApiCookieAuth('session')
@ApiTags('video')
@ApiError(401, 'SESSION_EXPIRED: an active account and session are required.')
export class VideoController implements OnModuleDestroy {
  private readonly store: Storage | null;
  constructor(
    @Inject(ApiDatabase) private readonly database: ApiDatabase,
    @Inject(apiConfigToken) private readonly config: ApiConfig,
  ) {
    this.store = config.video ? new Storage(config.video.storage) : null;
  }
  onModuleDestroy(): void {
    this.store?.client.destroy();
  }
  private context(req: Request) {
    if (!this.store || !this.config.auth) throw new ApiProblem('DEPENDENCY_UNAVAILABLE');
    if (req.headers.origin !== this.config.auth.webOrigin) throw new ApiProblem('FORBIDDEN');
    requireCsrf(req.cookies[sessionCookie] ?? '', req.headers['x-csrf-token']);
    return { db: this.database.client, actor: req.profile.id, store: this.store };
  }
  @Post('videos/upload-session')
  @RequireRoles('INSTRUCTOR')
  @ApiError(403, 'FORBIDDEN: requires an active instructor who owns the editable draft.')
  @ApiHeader({ name: 'If-Match' })
  @ApiHeader({ name: 'Idempotency-Key' })
  @schema(uploadBody)
  async start(
    @Req() req: Request,
    @Body() body: unknown,
  ): Promise<Awaited<ReturnType<typeof startUpload>>> {
    if (!req.headers['if-match']) throw new ApiProblem('PRECONDITION_REQUIRED');
    return startUpload(this.context(req), {
      body: parse(uploadBody, body),
      etag: req.headers['if-match'],
      key: key(req),
      correlationId: req.id,
    });
  }
  @Post('videos/:id/parts/sign')
  @ApiError(404, 'VIDEO_NOT_FOUND: no accessible upload for this video and session.')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @RequireRoles('INSTRUCTOR')
  @ApiError(403, 'FORBIDDEN: requires an active instructor who owns the editable draft.')
  @schema(signBody)
  async parts(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<Awaited<ReturnType<typeof sign>>> {
    return sign(this.context(req), parse(z.uuid(), id), parse(signBody, body));
  }
  @Post('videos/:id/complete')
  @ApiError(404, 'VIDEO_NOT_FOUND: no accessible upload for this video and session.')
  @HttpCode(202)
  @RequireRoles('INSTRUCTOR')
  @ApiError(403, 'FORBIDDEN: requires an active instructor who owns the editable draft.')
  @ApiHeader({ name: 'Idempotency-Key' })
  @schema(completeBody)
  async finish(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<Awaited<ReturnType<typeof complete>>> {
    return complete(this.context(req), parse(z.uuid(), id), parse(completeBody, body), key(req));
  }
  @Get('videos/:id/status')
  @ApiError(404, 'VIDEO_NOT_FOUND: requires the instructor owner, assigned reviewer or operator.')
  @Header('Cache-Control', 'no-store')
  @UseGuards(SessionGuard)
  async read(@Req() req: Request, @Param('id') id: string): Promise<Record<string, unknown>> {
    return status(this.database.client, req.profile, parse(z.uuid(), id));
  }
  @Post('lessons/:id/playback')
  @ApiError(
    403,
    'NO_ACCESS: requires enrollment for learning or ownership or assignment for preview.',
  )
  @ApiError(409, 'NOT_READY or IDEMPOTENCY_CONFLICT.')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @UseGuards(SessionGuard)
  @ApiHeader({ name: 'Idempotency-Key' })
  @schema(playBody)
  async open(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: unknown,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<Awaited<ReturnType<typeof playback>>['response']> {
    const ctx = this.context(req);
    if (!this.config.video) throw new ApiProblem('DEPENDENCY_UNAVAILABLE');
    const grant = await playback(
      ctx.db,
      {
        lesson: parse(z.uuid(), id),
        user: req.profile,
        key: key(req),
        signer: this.config.video.signer,
      },
      parse(playBody, body),
    );
    reply.setCookie('elearn_media', grant.token, {
      path: grant.path,
      secure: !this.config.auth?.localHttp,
      httpOnly: true,
      sameSite: 'strict',
      maxAge: profile.grantSeconds,
    });
    return grant.response;
  }
}
