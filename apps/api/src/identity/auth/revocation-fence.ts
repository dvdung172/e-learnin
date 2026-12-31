import { sql } from 'kysely';
import type { Transaction } from 'kysely';
import type { DB } from '@elearn/persistence';
import { ApiProblem } from '../../http/problem.ts';
import type { LoginIdentity, LogoutClaims } from './keycloak.ts';

function source(issuer: string, kind: 'sid' | 'sub'): string {
  return 'keycloak.revoked.' + kind + ':' + issuer;
}

async function lock(
  trx: Transaction<DB>,
  issuer: string,
  kind: 'sid' | 'sub',
  value: string,
): Promise<void> {
  await sql`select pg_advisory_xact_lock(hashtextextended(${JSON.stringify([issuer, kind, value])}, 0))`.execute(
    trx,
  );
}

export async function rejectRevokedIdentity(
  trx: Transaction<DB>,
  issuer: string,
  identity: LoginIdentity,
): Promise<void> {
  await lock(trx, issuer, 'sid', identity.sid);
  await lock(trx, issuer, 'sub', identity.subject);
  const revoked = await trx
    .selectFrom('inbox')
    .select('message_id')
    .where((eb) =>
      eb.or([
        eb.and([eb('source', '=', source(issuer, 'sid')), eb('message_id', '=', identity.sid)]),
        eb.and([
          eb('source', '=', source(issuer, 'sub')),
          eb('message_id', '=', identity.subject),
          eb('received_at', '>=', new Date(identity.issuedAt * 1000)),
        ]),
      ]),
    )
    .limit(1)
    .executeTakeFirst();
  if (revoked) throw new ApiProblem('INVALID_STATE');
}

export async function recordRevocation(
  trx: Transaction<DB>,
  issuer: string,
  claims: LogoutClaims,
  correlationId: string,
): Promise<void> {
  const kind = claims.sid ? 'sid' : 'sub';
  const value = claims.sid ?? claims.sub;
  if (!value) throw new ApiProblem('INVALID_LOGOUT_TOKEN');
  await lock(trx, issuer, kind, value);
  await trx
    .insertInto('inbox')
    .values({
      source: source(issuer, kind),
      message_id: value,
      outcome: 'REVOKED',
      received_at: new Date(claims.iat * 1000),
      correlation_id: correlationId,
    })
    .onConflict((conflict) =>
      conflict
        .columns(['source', 'message_id'])
        .doUpdateSet({ received_at: sql<Date>`greatest(inbox.received_at, excluded.received_at)` }),
    )
    .execute();
}
