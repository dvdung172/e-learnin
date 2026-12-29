import { Controller, Get, Header, Inject, Query, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { ApiError, correlationHeader } from '../http/openapi.ts';
import { EmptyQueryPipe } from '../http/query.ts';
import { sessionCookie, SessionReader } from './session-reader.ts';
import type { Profile } from './session-reader.ts';

@Controller()
@ApiTags('identity')
export class ProfileController {
  constructor(@Inject(SessionReader) private readonly sessions: SessionReader) {}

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
  me(@Req() request: FastifyRequest, @Query(EmptyQueryPipe) _query: object): Promise<Profile> {
    return this.sessions.read(request.cookies[sessionCookie]);
  }
}
