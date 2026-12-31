import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { apiConfigToken, type ApiConfig } from '../config.ts';
import { ApiDatabase } from '../database.ts';
import { ApiProblem } from '../http/problem.ts';
import { PasswordEvents } from './auth/password-events.ts';
import { digest, isSessionToken } from './auth/secrets.ts';

@Injectable()
export class ProfileService {
  constructor(
    @Inject(apiConfigToken) private readonly config: ApiConfig,
    @Inject(PasswordEvents) private readonly events: PasswordEvents,
    @Inject(ApiDatabase) private readonly database: ApiDatabase,
  ) {}

  async updateDisplayName(
    token: string | undefined,
    displayName: string,
  ): Promise<{ id: string; displayName: string }> {
    if (!isSessionToken(token)) throw new ApiProblem('SESSION_EXPIRED');
    const tokenHash = digest(token);
    const issuer = this.config.auth?.issuer;
    try {
      if (issuer) {
        const identity = await this.database.client
          .selectFrom('app_sessions as session')
          .innerJoin('users as user', 'user.id', 'session.user_id')
          .leftJoin(
            'auth_session_credentials as credentials',
            'credentials.token_hash',
            'session.token_hash',
          )
          .select(['user.id', 'user.subject'])
          .where('session.token_hash', '=', tokenHash)
          .where('session.revoked_at', 'is', null)
          .where('session.expires_at', '>', sql<Date>`clock_timestamp()`)
          .where('user.status', '=', 'ACTIVE')
          .where('user.issuer', '=', issuer)
          .where('credentials.id', 'is not', null)
          .executeTakeFirst();
        if (!identity) throw new ApiProblem('SESSION_EXPIRED');
        await this.events.reconcile(identity.id, identity.subject);
      }
      return await this.database.client.transaction().execute(async (trx) => {
        let query = trx
          .selectFrom('app_sessions as session')
          .innerJoin('users as user', 'user.id', 'session.user_id')
          .select('user.id')
          .where('session.token_hash', '=', tokenHash)
          .where('session.revoked_at', 'is', null)
          .where('session.expires_at', '>', sql<Date>`clock_timestamp()`)
          .where('user.status', '=', 'ACTIVE');
        if (issuer) {
          query = query
            .leftJoin(
              'auth_session_credentials as credentials',
              'credentials.token_hash',
              'session.token_hash',
            )
            .where('user.issuer', '=', issuer)
            .where('credentials.id', 'is not', null);
        }
        const active = await query.forUpdate('user').executeTakeFirst();
        if (!active) throw new ApiProblem('SESSION_EXPIRED');
        const updated = await trx
          .updateTable('users')
          .set({ display_name: displayName })
          .where('id', '=', active.id)
          .where('status', '=', 'ACTIVE')
          .returning(['id', 'display_name as displayName'])
          .executeTakeFirst();
        if (!updated) throw new ApiProblem('SESSION_EXPIRED');
        return { id: updated.id, displayName: updated.displayName };
      });
    } catch (error) {
      if (error instanceof ApiProblem) throw error;
      throw new ApiProblem('DEPENDENCY_UNAVAILABLE');
    }
  }
}
