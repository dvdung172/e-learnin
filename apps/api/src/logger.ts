import pino from 'pino';
import type { Logger } from 'pino';
import type { ApiConfig } from './config.ts';

export const apiLoggerToken = Symbol('api-logger');

export function createLogger(level: ApiConfig['logLevel']): Logger {
  return pino({
    base: { service: 'api' },
    level,
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: [
      'cookie',
      'authorization',
      'set-cookie',
      'password',
      'token',
      'req.headers',
      'res.headers',
    ],
  });
}
