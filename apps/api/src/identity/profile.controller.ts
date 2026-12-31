import { Body, Controller, Get, Header, Inject, Patch, Query, Req } from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { apiConfigToken, type ApiConfig } from '../config.ts';
import { ApiError, correlationHeader } from '../http/openapi.ts';
import { ApiProblem } from '../http/problem.ts';
import { EmptyQueryPipe } from '../http/query.ts';
import { isSessionToken, requireCsrf, sessionCookie } from './auth/secrets.ts';
import { ProfileService } from './profile.service.ts';
import { SessionReader } from './session-reader.ts';
import type { Profile } from './session-reader.ts';

const updateProfileBody = z.strictObject({
  displayName: z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(1).max(120)),
});

@Controller()
@ApiTags('identity')
export class ProfileController {
  constructor(
    @Inject(SessionReader) private readonly sessions: SessionReader,
    @Inject(ProfileService) private readonly profiles: ProfileService,
    @Inject(apiConfigToken) private readonly config: ApiConfig,
  ) {}

  @Get('me')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Read the current session profile.' })
  @ApiCookieAuth('session')
  @ApiOkResponse({
    headers: correlationHeader,
    schema: {
      type: 'object',
      required: ['id', 'displayName', 'email', 'roles'],
      properties: {
        id: { type: 'string', format: 'uuid' },
        displayName: { type: 'string' },
        email: { type: 'string', format: 'email' },
        roles: { type: 'array', items: { type: 'string' } },
      },
    },
  })
  @ApiError(400, 'Invalid query.')
  @ApiError(500, 'Unexpected server error.')
  @ApiError(401, 'An active application session is required.')
  @ApiError(429, 'Request limit exceeded.')
  @ApiError(503, 'Database unavailable.')
  async me(
    @Req() request: FastifyRequest,
    @Query(EmptyQueryPipe) _query: object,
  ): Promise<Profile> {
    const { profile } = await this.sessions.read(request.cookies[sessionCookie]);
    return profile;
  }

  @Patch('me')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Update the current user display name.' })
  @ApiCookieAuth('session')
  @ApiHeader({ name: 'Origin', required: true })
  @ApiHeader({ name: 'X-CSRF-Token', required: true })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['displayName'],
      additionalProperties: false,
      properties: {
        displayName: { type: 'string', minLength: 1, maxLength: 120 },
      },
    },
  })
  @ApiOkResponse({
    headers: correlationHeader,
    schema: {
      type: 'object',
      required: ['id', 'displayName'],
      properties: {
        id: { type: 'string', format: 'uuid' },
        displayName: { type: 'string' },
      },
    },
  })
  @ApiError(400, 'Invalid query.')
  @ApiError(401, 'An active application session is required.')
  @ApiError(403, 'Untrusted origin or invalid CSRF token.')
  @ApiError(422, 'INVALID_PROFILE for an invalid display name or unexpected fields.')
  @ApiError(429, 'Request limit exceeded.')
  @ApiError(500, 'Unexpected server error.')
  @ApiError(503, 'Database unavailable.')
  async updateMe(
    @Req() request: FastifyRequest,
    @Query(EmptyQueryPipe) _query: object,
    @Body() body: unknown,
  ): Promise<{ id: string; displayName: string }> {
    const origin = request.headers.origin;
    const allowedOrigin = this.config.auth?.webOrigin
      ? origin === this.config.auth.webOrigin
      : typeof origin === 'string' && this.config.origins.includes(origin);
    if (!allowedOrigin) throw new ApiProblem('FORBIDDEN');
    const token = request.cookies[sessionCookie];
    if (!isSessionToken(token)) throw new ApiProblem('SESSION_EXPIRED');
    requireCsrf(token, request.headers['x-csrf-token']);
    const parsed = updateProfileBody.safeParse(body);
    if (!parsed.success) throw new ApiProblem('INVALID_PROFILE');
    return this.profiles.updateDisplayName(token, parsed.data.displayName);
  }
}
