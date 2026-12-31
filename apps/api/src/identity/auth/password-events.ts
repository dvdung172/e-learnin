import { Inject, Injectable } from '@nestjs/common';
import type { BeforeApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { sql } from 'kysely';
import type { Logger } from 'pino';
import { z } from 'zod';
import { apiConfigToken } from '../../config.ts';
import type { ApiConfig } from '../../config.ts';
import { ApiDatabase } from '../../database.ts';
import { ApiProblem } from '../../http/problem.ts';
import { apiLoggerToken } from '../../logger.ts';
import type { AuthSettings } from './settings.ts';

const access = z.object({ access_token: z.string().min(1), expires_in: z.number().positive() });
const events = z
  .array(
    z.object({
      userId: z.string().min(1),
      sessionId: z.string().min(1).nullish(),
      type: z.literal('UPDATE_PASSWORD'),
      time: z.number().int().positive(),
    }),
  )
  .max(1);
type PasswordEvent = z.infer<typeof events>[number];
const batchSize = 20;
const requestTimeoutMs = 4000;
const sweepIntervalMs = 15000;
const tokenSafetySeconds = 10;

async function json(url: URL, request: RequestInit): Promise<unknown> {
  const response = await fetch(url, {
    ...request,
    redirect: 'error',
    signal: AbortSignal.timeout(requestTimeoutMs),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new ApiProblem('IDP_UNAVAILABLE');
  }
  return response.json();
}

@Injectable()
export class PasswordEvents implements OnModuleInit, BeforeApplicationShutdown {
  private access: { value: string; until: number } | undefined;
  private timer: NodeJS.Timeout | undefined;
  private pending: Promise<void> | undefined;
  private cursor: string | undefined;

  constructor(
    @Inject(apiConfigToken) private readonly config: ApiConfig,
    @Inject(ApiDatabase) private readonly database: ApiDatabase,
    @Inject(apiLoggerToken) private readonly logger: Logger,
  ) {}

  private async token(auth: AuthSettings): Promise<string> {
    if (this.access && this.access.until > Date.now()) return this.access.value;
    const start = Date.now();
    const url = new URL(auth.issuer + '/protocol/openid-connect/token');
    const data = access.parse(
      await json(url, {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: 'elearn-events',
          client_secret: auth.eventClientSecret,
        }),
      }),
    );
    this.access = {
      value: data.access_token,
      until: start + (data.expires_in - tokenSafetySeconds) * 1000,
    };
    return data.access_token;
  }

  async latest(subject: string): Promise<PasswordEvent | undefined> {
    const auth = this.config.auth;
    if (!auth) return;
    try {
      const url = new URL(auth.issuer);
      url.pathname = url.pathname.replace(/\/realms\/([^/]+)$/u, '/admin/realms/$1/events');
      url.search = new URLSearchParams({
        type: 'UPDATE_PASSWORD',
        user: subject,
        max: '1',
      }).toString();
      const [event] = events.parse(
        await json(url, {
          headers: { authorization: 'Bearer ' + (await this.token(auth)) },
        }),
      );
      if (event && event.userId !== subject) throw new ApiProblem('IDP_UNAVAILABLE');
      return event;
    } catch {
      this.access = undefined;
      throw new ApiProblem('IDP_UNAVAILABLE');
    }
  }

  async reconcile(id: string, subject: string): Promise<number | undefined> {
    const time = (await this.latest(subject))?.time;
    if (!time) return;
    const db = this.database.client;
    const affected = db
      .selectFrom('auth_session_credentials')
      .select('token_hash')
      .where('created_at', '<=', new Date(time));
    await db
      .updateTable('app_sessions')
      .set({ revoked_at: sql<Date>`clock_timestamp()` })
      .where('user_id', '=', id)
      .where('token_hash', 'in', affected)
      .where('revoked_at', 'is', null)
      .execute();
    return time;
  }

  onModuleInit(): void {
    if (!this.config.auth) return;
    this.timer = setInterval(() => {
      if (this.pending) return;
      this.pending = this.sweep()
        .catch(() => {
          this.logger.warn({ event: 'auth.password_sync_unavailable' });
        })
        .finally(() => {
          this.pending = undefined;
        });
    }, sweepIntervalMs).unref();
  }

  async beforeApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.pending;
  }

  private async sweep(): Promise<void> {
    const auth = this.config.auth;
    if (!auth) return;
    let query = this.database.client
      .selectFrom('users as u')
      .innerJoin('app_sessions as s', 's.user_id', 'u.id')
      .select(['u.id', 'u.subject'])
      .distinct()
      .where('u.issuer', '=', auth.issuer)
      .where('s.revoked_at', 'is', null)
      .where('s.expires_at', '>', sql<Date>`clock_timestamp()`);
    if (this.cursor) query = query.where('u.id', '>', this.cursor);
    const rows = await query.orderBy('u.id').limit(batchSize).execute();
    this.cursor = rows.length === batchSize ? rows.at(-1)?.id : undefined;
    const results = await Promise.allSettled(
      rows.map((row) => this.reconcile(row.id, row.subject)),
    );
    if (results.some((result) => result.status === 'rejected'))
      throw new ApiProblem('IDP_UNAVAILABLE');
  }
}
