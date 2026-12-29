import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { ApiDatabase } from '../database.ts';
import { ApiProblem } from '../http/problem.ts';

export const sessionCookie = 'elearn_session';

const sessionToken = /^[A-Za-z0-9_-]{43}$/;

export interface Profile {
  id: string;
  displayName: string;
  email: string;
  roles: string[];
}

@Injectable()
export class SessionReader {
  constructor(@Inject(ApiDatabase) private readonly database: ApiDatabase) {}

  async read(token: string | undefined): Promise<Profile> {
    if (!token || !sessionToken.test(token)) throw new ApiProblem('SESSION_EXPIRED');
    const digest = createHash('sha256').update(token).digest('hex');
    const rows = await this.database.client
      .selectFrom('app_sessions as session')
      .innerJoin('users as user', 'user.id', 'session.user_id')
      .leftJoin('user_roles as role', 'role.user_id', 'user.id')
      .select([
        'user.id',
        'user.display_name as displayName',
        'user.email',
        'role.role_code as role',
      ])
      .where('session.token_hash', '=', digest)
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
      id: first.id,
      displayName: first.displayName,
      email: first.email,
      roles: rows.flatMap(({ role }) => role ?? []),
    };
  }
}
