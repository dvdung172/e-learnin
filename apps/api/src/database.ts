import { Inject, Injectable } from '@nestjs/common';
import type { BeforeApplicationShutdown, OnApplicationShutdown } from '@nestjs/common';
import { createDatabase } from '@elearn/persistence';
import type { DB } from '@elearn/persistence';
import type { Kysely } from 'kysely';
import type { Logger } from 'pino';
import { apiConfigToken } from './config.ts';
import type { ApiConfig } from './config.ts';
import { apiLoggerToken } from './logger.ts';

@Injectable()
export class ApiDatabase implements BeforeApplicationShutdown, OnApplicationShutdown {
  readonly client: Kysely<DB>;
  private draining = false;

  constructor(
    @Inject(apiConfigToken) config: ApiConfig,
    @Inject(apiLoggerToken) private readonly logger: Logger,
  ) {
    this.client = createDatabase(
      {
        ...config.database,
        connectionTimeoutMillis: 1000,
        query_timeout: 2500,
        statement_timeout: 2000,
        options: '-c timezone=UTC',
      },
      () => this.logger.warn({ event: 'db.idle_connection_failed' }),
    );
  }

  async ready(): Promise<boolean> {
    if (this.draining) return false;
    try {
      const role = await this.client.selectFrom('roles').select('code').limit(1).executeTakeFirst();
      return !this.draining && role !== undefined;
    } catch {
      this.logger.warn({ event: 'db.readiness_failed' });
      return false;
    }
  }

  beforeApplicationShutdown(): void {
    this.draining = true;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client.destroy();
  }
}
