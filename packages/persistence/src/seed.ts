import type { Kysely } from 'kysely';
import type { DB } from './index.ts';

export async function seedLocalDatabase(db: Kysely<DB>): Promise<void> {
  await db
    .insertInto('course_categories')
    .values({ slug: 'local-demo', name: 'Local demo' })
    .onConflict((conflict) => conflict.column('slug').doNothing())
    .execute();
}
