import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { BeforeApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { sql } from 'kysely';
import type { Logger } from 'pino';
import { apiConfigToken } from '../../config.ts';
import type { ApiConfig } from '../../config.ts';
import { ApiDatabase } from '../../database.ts';
import { apiLoggerToken } from '../../logger.ts';
import { Keycloak } from './keycloak.ts';
import { openRefresh } from './secrets.ts';
import { logoutTopic } from './session-store.ts';

const maxTries = 6;

interface Job {
  id: string;
  credentialId: string;
  lock: string;
  tries: number;
}

@Injectable()
export class LogoutRetry implements OnModuleInit, BeforeApplicationShutdown {
  private timer: NodeJS.Timeout | undefined;
  private pending: Promise<void> | undefined;

  constructor(
    @Inject(apiConfigToken) private readonly config: ApiConfig,
    @Inject(ApiDatabase) private readonly database: ApiDatabase,
    @Inject(Keycloak) private readonly keycloak: Keycloak,
    @Inject(apiLoggerToken) private readonly logger: Logger,
  ) {}

  onModuleInit(): void {
    if (!this.config.auth) return;
    this.timer = setInterval(() => {
      if (this.pending) return;
      this.pending = this.tick().finally(() => {
        this.pending = undefined;
      });
    }, 5000).unref();
  }

  async beforeApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.pending;
  }

  private async tick(): Promise<void> {
    await this.flush();
    try {
      await this.database.client
        .deleteFrom('auth_login_flows')
        .where('expires_at', '<', sql<Date>`clock_timestamp()`)
        .execute();
      await this.database.client
        .deleteFrom('auth_session_credentials')
        .where('expires_at', '<', sql<Date>`clock_timestamp()`)
        .execute();
    } catch {
      this.logger.warn({ event: 'auth.cleanup_failed' });
    }
  }

  private async claim(id?: string): Promise<Job | undefined> {
    return this.database.client.transaction().execute(async (trx) => {
      let query = trx
        .selectFrom('outbox')
        .select(['id', 'dedupe_key', 'tries'])
        .where('topic', '=', logoutTopic)
        .where('sent_at', 'is', null)
        .where('tries', '<', maxTries)
        .where('available_at', '<=', sql<Date>`clock_timestamp()`)
        .where((eb) =>
          eb.or([
            eb('locked_until', 'is', null),
            eb('locked_until', '<=', sql<Date>`clock_timestamp()`),
          ]),
        );
      if (id) query = query.where('id', '=', id);
      const row = await query
        .orderBy('available_at')
        .orderBy('id')
        .limit(1)
        .forUpdate()
        .skipLocked()
        .executeTakeFirst();
      if (!row) return;
      const lock = randomUUID();
      await trx
        .updateTable('outbox')
        .set({
          lock_token: lock,
          locked_until: sql<Date>`clock_timestamp() + interval '30 seconds'`,
        })
        .where('id', '=', row.id)
        .execute();
      return { id: row.id, credentialId: row.dedupe_key, lock, tries: row.tries };
    });
  }

  private async send(job: Job): Promise<boolean> {
    try {
      const credential = await this.database.client
        .selectFrom('auth_session_credentials')
        .select('sealed_refresh_token')
        .where('id', '=', job.credentialId)
        .where('expires_at', '>', sql<Date>`clock_timestamp()`)
        .executeTakeFirst();
      if (!credential) return true;
      const refresh = await openRefresh(
        credential.sealed_refresh_token,
        this.keycloak.settings().sealingKey,
      );
      return await this.keycloak.endSession(refresh);
    } catch {
      return false;
    }
  }

  async flush(id?: string): Promise<void> {
    if (!this.config.auth) return;
    try {
      const job = await this.claim(id);
      if (!job) return;
      const sent = await this.send(job);
      await this.database.client.transaction().execute(async (trx) => {
        const update = await trx
          .updateTable('outbox')
          .set({
            sent_at: sent ? sql<Date>`clock_timestamp()` : null,
            tries: job.tries + 1,
            available_at: new Date(Date.now() + Math.min(300, 2 ** job.tries * 5) * 1000),
            last_error: sent ? null : 'IDP_UNAVAILABLE',
            locked_until: null,
            lock_token: null,
          })
          .where('id', '=', job.id)
          .where('lock_token', '=', job.lock)
          .executeTakeFirst();
        if (sent && update.numUpdatedRows === 1n) {
          await trx
            .deleteFrom('auth_session_credentials')
            .where('id', '=', job.credentialId)
            .execute();
        }
      });
      if (!sent) this.logger.warn({ event: 'auth.sso_logout_pending', attempt: job.tries + 1 });
    } catch {
      this.logger.warn({ event: 'auth.sso_logout_dispatch_failed' });
    }
  }
}
