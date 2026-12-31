import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { ApiDatabase } from '../../database.ts';
import { ApiProblem } from '../../http/problem.ts';
import { Keycloak, type AuthorizationIntent } from './keycloak.ts';
import { digest, flowSeconds, isSessionToken, randomToken } from './secrets.ts';

export interface StartedFlow {
  authorizationUrl: string;
  browser: string;
}

function localPath(path: string, origin: string): string {
  if (
    !path.startsWith('/') ||
    /^\/(?:\/|%2f|%5c)/i.test(path) ||
    /[\\\s\p{Cc}]|%0[0-9a-f]|%1[0-9a-f]|%7f/iu.test(path)
  ) {
    throw new ApiProblem('BAD_RETURN');
  }
  const url = new URL(path, origin);
  if (url.origin !== origin || url.pathname.startsWith('//')) throw new ApiProblem('BAD_RETURN');
  return url.pathname + url.search + url.hash;
}

@Injectable()
export class LoginFlows {
  constructor(
    @Inject(ApiDatabase) private readonly database: ApiDatabase,
    @Inject(Keycloak) private readonly keycloak: Keycloak,
  ) {}

  async start(returnTo: string, intent: AuthorizationIntent): Promise<StartedFlow> {
    const destination = localPath(returnTo, this.keycloak.settings().webOrigin);
    const state = randomToken();
    const browser = randomToken();
    const nonce = randomToken();
    const verifier = randomToken();
    const authorizationUrl = await this.keycloak.authorization({ state, nonce, verifier }, intent);
    await this.database.client
      .insertInto('auth_login_flows')
      .values({
        state_hash: digest(state),
        browser_hash: digest(browser),
        nonce,
        verifier,
        return_to: destination,
        expires_at: new Date(Date.now() + flowSeconds * 1000),
      })
      .execute();
    return { authorizationUrl, browser };
  }

  async consume(
    state: string,
    browser: string | undefined,
  ): Promise<{
    nonce: string;
    verifier: string;
    return_to: string;
  }> {
    if (!isSessionToken(state) || !isSessionToken(browser)) throw new ApiProblem('INVALID_STATE');
    const flow = await this.database.client
      .deleteFrom('auth_login_flows')
      .where('state_hash', '=', digest(state))
      .where('browser_hash', '=', digest(browser))
      .where('expires_at', '>', sql<Date>`clock_timestamp()`)
      .returning(['nonce', 'verifier', 'return_to'])
      .executeTakeFirst();
    if (!flow) throw new ApiProblem('INVALID_STATE');
    return flow;
  }
}
