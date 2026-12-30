import { ApiResponse } from '@nestjs/swagger';

export const correlationHeader = {
  'x-correlation-id': {
    description: 'Request correlation UUID.',
    schema: { type: 'string', format: 'uuid' },
  },
};

export function ApiError(status: number, description: string): MethodDecorator & ClassDecorator {
  return ApiResponse({
    status,
    description,
    headers: correlationHeader,
    content: {
      'application/problem+json': {
        schema: {
          type: 'object',
          required: ['type', 'title', 'status', 'code', 'detail', 'correlationId'],
          properties: {
            type: { type: 'string', example: 'about:blank' },
            title: { type: 'string' },
            status: { type: 'integer', example: status },
            code: { type: 'string' },
            detail: { type: 'string' },
            correlationId: { type: 'string', format: 'uuid' },
          },
        },
      },
    },
  });
}
