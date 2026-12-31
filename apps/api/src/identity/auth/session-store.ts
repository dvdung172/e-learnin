import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { Transaction } from 'kysely';
import type { DB } from '@elearn/persistence';
import { ApiDatabase } from '../../database.ts';
import { ApiProblem } from '../../http/problem.ts';
import type { LoginIdentity } from './keycloak.ts';
import { PasswordEvents } from './password-events.ts';
import { rejectRevokedIdentity } from './revocation-fence.ts';
import { digest, isSessionToken, randomToken, requireCsrf, sealRefresh } from './secrets.ts';
import type { AuthSettings } from './settings.ts';

export const logoutTopic = 'identity.sso-logout.v1';

async function syncIdentity(
  trx: Transaction<DB>,
  issuer: string,
  profile: LoginIdentity,
): Promise<string> {
  const inserted = await trx
    .insertInto('users')
    .values({
      issuer,
      subject: profile.subject,
      email: profile.email,
      display_name: profile.displayName,
    })
    .onConflict((conflict) => conflict.columns(['issuer', 'subject']).doNothing())
    .returning('id')
    .executeTakeFirst();
  if (inserted) {
    await trx
      .insertInto('user_roles')
      .values({ user_id: inserted.id, role_code: 'STUDENT' })
      .execute();
    return inserted.id;
  }
  const existing = await trx
    .selectFrom('users')
    .select(['id', 'status'])
    .where('issuer', '=', issuer)
    .where('subject', '=', profile.subject)
    .forUpdate()
    .executeTakeFirstOrThrow();
  if (existing.status !== 'ACTIVE') throw new ApiProblem('ACCOUNT_LOCKED');
  await trx
    .updateTable('users')
    .set({ email: profile.email })
    .where('id', '=', existing.id)
    .execute();
  return existing.id;
}

@Injectable()
export class SessionStore {
  constructor(
    @Inject(PasswordEvents) private readonly events: PasswordEvents,
    @Inject(ApiDatabase) private readonly database: ApiDatabase,
  ) {}

  private async checkPasswordReset(profile: LoginIdentity): Promise<void> {
    const reset = await this.events.latest(profile.subject);
    if (reset) {
      const resetSecond = Math.floor(reset.time / 1000);
      const sameSession = reset.sessionId === profile.sid;
      if (
        profile.issuedAt < resetSecond ||
        (!sameSession && (profile.authenticatedAt ?? profile.issuedAt) < resetSecond)
      ) {
        throw new ApiProblem('INVALID_STATE');
      }
    }
  }

  async create(
    profile: LoginIdentity,
    config: AuthSettings,
    previous: string | undefined,
  ): Promise<{ token: string; maxAge: number }> {
    await this.checkPasswordReset(profile);
    const token = randomToken();
    const hash = digest(token);
    const sealed = await sealRefresh(profile.refresh, config.sealingKey);
    const maxAge = Math.min(config.sessionSeconds, profile.refreshExpiresIn);
    await this.database.client.transaction().execute(async (trx) => {
      await rejectRevokedIdentity(trx, config.issuer, profile);
      const id = await syncIdentity(trx, config.issuer, profile);
      await trx
        .insertInto('app_sessions')
        .values({
          token_hash: hash,
          user_id: id,
          oidc_sid: profile.sid,
          expires_at: new Date(Date.now() + maxAge * 1000),
        })
        .execute();
      await trx
        .insertInto('auth_session_credentials')
        .values({
          token_hash: hash,
          sealed_refresh_token: sealed,
          mfa: profile.mfa,
          expires_at: new Date(Date.now() + profile.refreshExpiresIn * 1000),
        })
        .execute();
      if (isSessionToken(previous)) {
        await trx
          .updateTable('app_sessions')
          .set({ revoked_at: sql<Date>`clock_timestamp()` })
          .where('token_hash', '=', digest(previous))
          .where('revoked_at', 'is', null)
          .execute();
      }
    });
    return { token, maxAge };
  }

  async revoke(
    token: string | undefined,
    csrf: unknown,
    correlationId: string,
  ): Promise<string | undefined> {
    if (!isSessionToken(token)) return;
    return this.database.client.transaction().execute(async (trx) => {
      const session = await trx
        .selectFrom('app_sessions')
        .select('token_hash')
        .where('token_hash', '=', digest(token))
        .where('revoked_at', 'is', null)
        .where('expires_at', '>', sql<Date>`clock_timestamp()`)
        .forUpdate()
        .executeTakeFirst();
      if (!session) return;
      requireCsrf(token, csrf);
      await trx
        .updateTable('app_sessions')
        .set({ revoked_at: sql<Date>`clock_timestamp()` })
        .where('token_hash', '=', session.token_hash)
        .execute();
      const credential = await trx
        .selectFrom('auth_session_credentials')
        .select('id')
        .where('token_hash', '=', session.token_hash)
        .executeTakeFirst();
      if (!credential) return;
      const job = await trx
        .insertInto('outbox')
        .values({
          topic: logoutTopic,
          dedupe_key: credential.id,
          payload: { credentialId: credential.id },
          correlation_id: correlationId,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      return job.id;
    });
  }
}
