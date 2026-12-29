import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { ApiDatabase } from '../../database.ts';
import { Keycloak } from './keycloak.ts';
import { recordRevocation } from './revocation-fence.ts';

@Injectable()
export class Backchannel {
  constructor(
    @Inject(ApiDatabase) private readonly database: ApiDatabase,
    @Inject(Keycloak) private readonly keycloak: Keycloak,
  ) {}

  async revoke(token: string, correlationId: string): Promise<void> {
    const issuer = this.keycloak.settings().issuer;
    const claims = await this.keycloak.logoutClaims(token);
    await this.database.client.transaction().execute(async (trx) => {
      const receipt = await trx
        .insertInto('inbox')
        .values({
          source: 'keycloak.logout:' + issuer,
          message_id: claims.jti,
          outcome: 'REVOKED',
          correlation_id: correlationId,
        })
        .onConflict((conflict) => conflict.columns(['source', 'message_id']).doNothing())
        .returning('message_id')
        .executeTakeFirst();
      if (!receipt) return;
      await recordRevocation(trx, issuer, claims, correlationId);
      let users = trx.selectFrom('users').select('id').where('issuer', '=', issuer);
      if (claims.sub) users = users.where('subject', '=', claims.sub);
      let sessions = trx
        .updateTable('app_sessions')
        .set({ revoked_at: sql<Date>`clock_timestamp()` })
        .where('user_id', 'in', users)
        .where('revoked_at', 'is', null);
      if (claims.sid) sessions = sessions.where('oidc_sid', '=', claims.sid);
      if (!claims.sid) {
        const newer = trx
          .selectFrom('auth_session_credentials')
          .select('token_hash')
          .where('created_at', '>', new Date((claims.iat + 1) * 1000));
        sessions = sessions.where('token_hash', 'not in', newer);
      }
      await sessions.execute();
    });
  }
}
