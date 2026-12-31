import type { DB } from '@elearn/persistence';
import type { Transaction } from 'kysely';

export async function currentRoles(trx: Transaction<DB>, actor: string): Promise<Set<string>> {
  const user = await trx
    .selectFrom('users')
    .select('id')
    .where('id', '=', actor)
    .where('status', '=', 'ACTIVE')
    .forShare()
    .executeTakeFirst();
  if (!user) return new Set();
  const roles = await trx
    .selectFrom('user_roles')
    .select('role_code')
    .where('user_id', '=', actor)
    .orderBy('role_code')
    .forShare()
    .execute();
  return new Set(roles.map(({ role_code }) => role_code));
}
