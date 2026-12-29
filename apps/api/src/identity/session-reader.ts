import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { ApiDatabase } from '../database.ts';
import { ApiProblem } from '../http/problem.ts';

import { digest, isSessionToken } from './auth/secrets.ts';

export interface Profile {
  id: string;
  displayName: string;
  email: string;
  roles: string[];
}

@Injectable()
export class SessionReader {
  constructor(@Inject(ApiDatabase) private readonly database: ApiDatabase) {}

  async read(token: string | undefined): Promise<{ profile: Profile; mfa: boolean }> {
    if (!isSessionToken(token)) throw new ApiProblem('SESSION_EXPIRED');
    const rows = await this.database.client
      .selectFrom('app_sessions as session')
      .innerJoin('users as user', 'user.id', 'session.user_id')
      .leftJoin(
        'auth_session_credentials as credentials',
        'credentials.token_hash',
        'session.token_hash',
      )
      .leftJoin('user_roles as role', 'role.user_id', 'user.id')
      .select([
        'user.id',
        'user.display_name as displayName',
        'user.email',
        'role.role_code as role',
        'credentials.mfa',
      ])
      .where('session.token_hash', '=', digest(token))
      .where('session.revoked_at', 'is', null)
      .where('session.expires_at', '>', sql<Date>`clock_timestamp()`)
      .where('user.status', '=', 'ACTIVE')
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
