import { Controller, Get, Header, Inject, Query } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiDatabase } from '../database.ts';
import { ApiError, correlationHeader } from '../http/openapi.ts';
import { ApiProblem } from '../http/problem.ts';
import { EmptyQueryPipe } from '../http/query.ts';

const ok = { status: 'ok' } as const;
const healthResponse = {
  headers: correlationHeader,
  schema: {
    type: 'object',
    required: ['status'],
    properties: { status: { type: 'string', enum: ['ok'] } },
  },
};

@Controller('health')
@ApiTags('health')
@SkipThrottle()
export class HealthController {
  constructor(@Inject(ApiDatabase) private readonly database: ApiDatabase) {}

  @Get('live')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse(healthResponse)
  @ApiError(400, 'Invalid query.')
  @ApiError(500, 'Unexpected server error.')
  live(@Query(EmptyQueryPipe) _query: object): typeof ok {
    return ok;
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse(healthResponse)
  @ApiError(400, 'Invalid query.')
  @ApiError(500, 'Unexpected server error.')
  @ApiError(503, 'API is draining or the database is unavailable.')
  async ready(@Query(EmptyQueryPipe) _query: object): Promise<typeof ok> {
    if (!(await this.database.ready())) throw new ApiProblem('DEPENDENCY_UNAVAILABLE');
    return ok;
  }
}
