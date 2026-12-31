import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { apiConfigToken, type ApiConfig } from '../config.ts';
import { ApiDatabase } from '../database.ts';
import { ApiProblem } from '../http/problem.ts';
import { PasswordEvents } from './auth/password-events.ts';
import { digest, isSessionToken } from './auth/secrets.ts';

export interface Profile {
  id: string;
  displayName: string;
  email: string;
  roles: string[];
}

@Injectable()
export class SessionReader {
  constructor(
    @Inject(apiConfigToken) private readonly config: ApiConfig,
    @Inject(PasswordEvents) private readonly events: PasswordEvents,
    @Inject(ApiDatabase) private readonly database: ApiDatabase,
  ) {}

  private activeSession(token: string) {
    return this.database.client
      .selectFrom('app_sessions as session')
      .innerJoin('users as user', 'user.id', 'session.user_id')
      .leftJoin(
        'auth_session_credentials as credentials',
        'credentials.token_hash',
        'session.token_hash',
      )
      .where('session.token_hash', '=', digest(token))
      .where('session.revoked_at', 'is', null)
      .where('session.expires_at', '>', sql<Date>`clock_timestamp()`)
      .where('user.status', '=', 'ACTIVE');
  }

  async read(token: string | undefined): Promise<{ profile: Profile; mfa: boolean }> {
    if (!isSessionToken(token)) throw new ApiProblem('SESSION_EXPIRED');
    const active = this.activeSession(token);
    const issuer = this.config.auth?.issuer;
    if (issuer) {
      const identity = await active
        .select(['user.id', 'user.subject'])
        .where('user.issuer', '=', issuer)
        .where('credentials.id', 'is not', null)
        .executeTakeFirst()
        .catch(() => {
          throw new ApiProblem('DEPENDENCY_UNAVAILABLE');
        });
      if (!identity) throw new ApiProblem('SESSION_EXPIRED');
      await this.events.reconcile(identity.id, identity.subject);
    }
    const rows = await active
      .leftJoin('user_roles as role', 'role.user_id', 'user.id')
      .select([
        'user.id',
        'user.display_name as displayName',
        'user.email',
        'role.role_code as role',
        'credentials.mfa',
      ])
      .orderBy('role.role_code')
      .execute()
      .catch(() => {
        throw new ApiProblem('DEPENDENCY_UNAVAILABLE');
      });
    const first = rows[0];
    if (!first) throw new ApiProblem('SESSION_EXPIRED');
    return {
      profile: {
        id: first.id,
        displayName: first.displayName,
        email: first.email,
        roles: rows.flatMap(({ role }) => role ?? []),
      },
      mfa: first.mfa === true,
    };
  }
}
