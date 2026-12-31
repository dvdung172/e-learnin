import { Catch, HttpException } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';

const problems = {
  PRECONDITION_REQUIRED: [428, 'Video request failed', 'Precondition required.'],
  NOT_READY: [409, 'Video request failed', 'Not ready.'],
  VIDEO_EXISTS: [409, 'Video request failed', 'Video exists.'],
  IDEMPOTENCY_CONFLICT: [409, 'Video request failed', 'Idempotency conflict.'],
  STALE_VERSION: [412, 'Video request failed', 'Stale version.'],
  UPLOAD_EXPIRED: [410, 'Video request failed', 'Upload expired.'],
  MISSING_PARTS: [409, 'Video request failed', 'Missing parts.'],
  INVALID_PART: [422, 'Video request failed', 'Invalid part.'],
  FILE_CHANGED: [409, 'Video request failed', 'File changed.'],
  VIDEO_NOT_FOUND: [404, 'Video request failed', 'Video not found.'],
  BAD_RETURN: [400, 'Bad Request', 'The return path is not allowed.'],
  INVALID_STATE: [
    400,
    'Bad Request',
    'The authorization transaction is invalid or no longer active.',
  ],
  INVALID_LOGOUT_TOKEN: [400, 'Bad Request', 'The logout token could not be verified.'],
  ACCOUNT_LOCKED: [403, 'Forbidden', 'The account is locked.'],
  IDP_UNAVAILABLE: [503, 'Service Unavailable', 'The identity provider is unavailable.'],
  INVALID_REQUEST: [400, 'Bad Request', 'The request does not match the API contract.'],
  INVALID_PROFILE: [422, 'Unprocessable Entity', 'The display name is invalid.'],
  SESSION_EXPIRED: [401, 'Unauthorized', 'An active session is required.'],
  NO_ACCESS: [403, 'Forbidden', 'Playback access is denied.'],
  FORBIDDEN: [403, 'Forbidden', 'Access to this resource is denied.'],
  NOT_FOUND: [404, 'Not Found', 'The requested resource was not found.'],
  PAYLOAD_TOO_LARGE: [413, 'Payload Too Large', 'The request body exceeds the size limit.'],
  UNSUPPORTED_MEDIA_TYPE: [415, 'Unsupported Media Type', 'This content type is not accepted.'],
  RATE_LIMITED: [429, 'Too Many Requests', 'Wait before sending another request.'],
  INTERNAL_ERROR: [500, 'Internal Server Error', 'The request could not be completed.'],
  DEPENDENCY_UNAVAILABLE: [503, 'Service Unavailable', 'A required dependency is unavailable.'],
} as const;

type ProblemCode = keyof typeof problems;

const codesByStatus = new Map<number, ProblemCode>([
  [400, 'INVALID_REQUEST'],
  [401, 'SESSION_EXPIRED'],
  [403, 'FORBIDDEN'],
  [404, 'NOT_FOUND'],
  [413, 'PAYLOAD_TOO_LARGE'],
  [415, 'UNSUPPORTED_MEDIA_TYPE'],
  [429, 'RATE_LIMITED'],
  [500, 'INTERNAL_ERROR'],
  [503, 'DEPENDENCY_UNAVAILABLE'],
]);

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
      .header('Referrer-Policy', 'no-referrer')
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
