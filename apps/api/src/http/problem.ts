import { Catch, HttpException } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';

const problems = {
  INVALID_REQUEST: [400, 'Bad Request', 'The request does not match the API contract.'],
  SESSION_EXPIRED: [401, 'Unauthorized', 'An active session is required.'],
  FORBIDDEN: [403, 'Forbidden', 'Access to this resource is denied.'],
  NOT_FOUND: [404, 'Not Found', 'The requested resource was not found.'],
  PAYLOAD_TOO_LARGE: [413, 'Payload Too Large', 'The request body exceeds the size limit.'],
  UNSUPPORTED_MEDIA_TYPE: [415, 'Unsupported Media Type', 'This content type is not accepted.'],
  RATE_LIMITED: [429, 'Too Many Requests', 'Wait before sending another request.'],
  INTERNAL_ERROR: [500, 'Internal Server Error', 'The request could not be completed.'],
  DEPENDENCY_UNAVAILABLE: [503, 'Service Unavailable', 'A required dependency is unavailable.'],
} as const;

type ProblemCode = keyof typeof problems;

const codesByStatus = new Map<number, ProblemCode>(
  Object.entries(problems).map(([code, value]) => [value[0], code as ProblemCode]),
);

export class ApiProblem extends HttpException {
  constructor(readonly code: ProblemCode) {
    super(problems[code][1], problems[code][0]);
  }
}

function errorStatus(error: unknown): number {
  if (error instanceof HttpException) return error.getStatus();
  if (
    error &&
    typeof error === 'object' &&
    'statusCode' in error &&
    typeof error.statusCode === 'number'
  ) {
    return error.statusCode;
  }
  return 500;
}

@Catch()
export class ProblemFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<FastifyRequest>();
    const reply = context.getResponse<FastifyReply>();
    const code =
      exception instanceof ApiProblem
        ? exception.code
        : (codesByStatus.get(errorStatus(exception)) ?? 'INTERNAL_ERROR');
    const [status, title, detail] = problems[code];
    if (status === 503) reply.header('Retry-After', '2');
    void reply
      .status(status)
      .header('Cache-Control', 'no-store')
      .type('application/problem+json')
      .send({
        type: 'about:blank',
        title,
        status,
        code,
        detail,
        correlationId: request.id,
      });
  }
}
