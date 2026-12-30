import { Inject, Injectable } from '@nestjs/common';
import {
  allowInsecureRequests,
  authorizationCodeGrant,
  buildAuthorizationUrl,
  calculatePKCECodeChallenge,
  ClientSecretPost,
  discovery,
  enableNonRepudiationChecks,
} from 'openid-client';
import type { Configuration } from 'openid-client';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';
import { apiConfigToken } from '../../config.ts';
import type { ApiConfig } from '../../config.ts';
import { ApiProblem } from '../../http/problem.ts';
import type { AuthSettings } from './settings.ts';

const identifier = z.string().min(1).max(255);
const claimsSchema = z.object({
  sub: identifier,
  sid: identifier,
  iat: z.number().int(),
  auth_time: z.number().int().nonnegative().optional(),
  email: z.email().max(320),
  email_verified: z.literal(true),
  name: z.string().trim().min(1).max(160).optional(),
  preferred_username: z.string().trim().min(1).max(160).optional(),
  acr: z.string().optional(),
});

const event = 'http://schemas.openid.net/event/backchannel-logout';
const logoutClaims = z
  .object({
    jti: identifier,
    iat: z.number().int(),
    sid: identifier.optional(),
    sub: identifier.optional(),
    events: z.object({ [event]: z.strictObject({}) }),
    nonce: z.never().optional(),
  })
  .refine(({ sid, sub }) => Boolean(sid || sub));

export type LogoutClaims = z.infer<typeof logoutClaims>;

export interface LoginIdentity {
  subject: string;
  sid: string;
  issuedAt: number;
  authenticatedAt: number | undefined;
  email: string;
  displayName: string;
  mfa: boolean;
  refresh: string;
  refreshExpiresIn: number;
}

export type AuthorizationIntent = 'login' | 'register' | 'forgot-password';

export interface FlowChecks {
  state: string;
  nonce: string;
  verifier: string;
}

@Injectable()
export class Keycloak {
  private connection: Promise<Configuration> | undefined;
  private jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

  constructor(@Inject(apiConfigToken) private readonly config: ApiConfig) {}

  settings(): AuthSettings {
    if (!this.config.auth) throw new ApiProblem('IDP_UNAVAILABLE');
    return this.config.auth;
  }

  private async client(): Promise<Configuration> {
    const settings = this.settings();
    this.connection ??= discovery(
      new URL(settings.issuer),
      settings.clientId,
      { client_secret: settings.clientSecret, id_token_signed_response_alg: 'RS256' },
      ClientSecretPost(settings.clientSecret),
      {
        execute: settings.localHttp ? [allowInsecureRequests] : [],
        timeout: 4,
      },
    )
      .then((client) => {
        const meta = client.serverMetadata();
        const origin = new URL(settings.issuer).origin;
        const endpoints = [
          meta.authorization_endpoint,
          meta.token_endpoint,
          meta.jwks_uri,
          meta.end_session_endpoint,
        ];
        if (
          meta.issuer !== settings.issuer ||
          endpoints.some((url) => !url || new URL(url).origin !== origin) ||
          !meta.code_challenge_methods_supported?.includes('S256')
        )
          throw new Error('OIDC metadata rejected.');
        enableNonRepudiationChecks(client);
        return client;
      })
      .catch(() => {
        this.connection = undefined;
        throw new ApiProblem('IDP_UNAVAILABLE');
      });
    return this.connection;
  }

  async authorization(flow: FlowChecks, intent: AuthorizationIntent): Promise<string> {
    const client = await this.client();
    return buildAuthorizationUrl(client, {
      redirect_uri: this.settings().callback,
      scope: 'openid profile email',
      response_type: 'code',
      prompt: intent === 'register' ? 'create' : 'login',
      state: flow.state,
      nonce: flow.nonce,
      code_challenge: await calculatePKCECodeChallenge(flow.verifier),
      code_challenge_method: 'S256',
    }).href;
  }

  async identity(query: URLSearchParams, flow: FlowChecks): Promise<LoginIdentity> {
    const client = await this.client();
    const callback = new URL(this.settings().callback);
    callback.search = query.toString();
    let response;
    try {
      response = await authorizationCodeGrant(client, callback, {
        pkceCodeVerifier: flow.verifier,
        expectedState: flow.state,
        expectedNonce: flow.nonce,
        idTokenExpected: true,
      });
    } catch (error) {
      if (error instanceof Error && ['TimeoutError', 'TypeError'].includes(error.name)) {
        throw new ApiProblem('IDP_UNAVAILABLE');
      }
      throw new ApiProblem('INVALID_STATE');
    }
    const claims = claimsSchema.safeParse(response.claims());
    if (!claims.success || !response.refresh_token) throw new ApiProblem('INVALID_STATE');
    const profile = claims.data;
    const lifetime = response['refresh_expires_in'];
    return {
      subject: profile.sub,
      sid: profile.sid,
      issuedAt: profile.iat,
      authenticatedAt: profile.auth_time,
      email: profile.email,
      displayName: profile.name ?? profile.preferred_username ?? profile.email.slice(0, 160),
      mfa: profile.acr === '2',
      refresh: response.refresh_token,
      refreshExpiresIn:
        typeof lifetime === 'number' && lifetime > 0 ? lifetime : this.settings().sessionSeconds,
    };
  }

  async logoutClaims(token: string): Promise<LogoutClaims> {
    const settings = this.settings();
    const client = await this.client();
    const jwksUri = client.serverMetadata().jwks_uri;
    if (!jwksUri) throw new ApiProblem('IDP_UNAVAILABLE');
    this.jwks ??= createRemoteJWKSet(new URL(jwksUri), { timeoutDuration: 4000 });
    try {
      const verified = await jwtVerify(token, this.jwks, {
        issuer: settings.issuer,
        audience: settings.clientId,
        algorithms: ['RS256'],
        requiredClaims: ['iat', 'jti'],
        maxTokenAge: '2 minutes',
        clockTolerance: 5,
      });
      return logoutClaims.parse(verified.payload);
    } catch {
      throw new ApiProblem('INVALID_LOGOUT_TOKEN');
    }
  }

  async endSession(refresh: string): Promise<boolean> {
    const settings = this.settings();
    const endpoint = (await this.client()).serverMetadata().end_session_endpoint;
    if (!endpoint) throw new ApiProblem('IDP_UNAVAILABLE');
    const response = await fetch(endpoint, {
      method: 'POST',
      body: new URLSearchParams({
        client_id: settings.clientId,
        client_secret: settings.clientSecret,
        refresh_token: refresh,
      }),
      signal: AbortSignal.timeout(4000),
      redirect: 'error',
    });
    if (response.ok) return true;
    if (response.status !== 400) {
      await response.body?.cancel();
      return false;
    }
    const json: unknown = await response.json().catch(() => null);
    return z.object({ error: z.literal('invalid_grant') }).safeParse(json).success;
  }
}
