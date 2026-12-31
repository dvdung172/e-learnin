import { applyDecorators, Inject, Injectable, SetMetadata, UseGuards } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { ApiProblem } from '../http/problem.ts';
import { sessionCookie } from './auth/secrets.ts';
import { SessionReader } from './session-reader.ts';
import type { Profile } from './session-reader.ts';

type Role = 'STUDENT' | 'INSTRUCTOR' | 'ADMIN' | 'REVIEWER' | 'OPERATOR';
const rolesKey = Symbol('required-roles');

export function RequireRoles(...roles: [Role, ...Role[]]): MethodDecorator & ClassDecorator {
  return applyDecorators(SetMetadata(rolesKey, roles), UseGuards(SessionGuard));
}

interface SessionRequest extends FastifyRequest {
  profile?: Profile;
}

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(SessionReader) private readonly sessions: SessionReader,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SessionRequest>();
    const { profile, mfa } = await this.sessions.read(request.cookies[sessionCookie]);
    const roles = this.reflector.getAllAndMerge<Role[]>(rolesKey, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (roles?.some((role) => !profile.roles.includes(role) || (role === 'ADMIN' && !mfa))) {
      throw new ApiProblem('FORBIDDEN');
    }
    request.profile = profile;
    return true;
  }
}
