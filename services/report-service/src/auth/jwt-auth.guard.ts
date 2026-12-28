import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createRemoteJWKSet, jwtVerify, JWTPayload } from 'jose';
import { PUBLIC_KEY, AuthenticatedUser } from './roles';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  private jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

  constructor(private readonly reflector: Reflector) {}

  private getJwks() {
    if (!this.jwks) {
      const jwksUrl = process.env.KEYCLOAK_JWKS_URL;
      if (!jwksUrl) {
        throw new UnauthorizedException('KEYCLOAK_JWKS_URL is not configured');
      }
      this.jwks = createRemoteJWKSet(new URL(jwksUrl));
    }
    return this.jwks;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest();
    const authHeader: string | undefined = req.headers?.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing Bearer token');
    }

    const token = authHeader.slice(7).trim();
    try {
      const issuer = process.env.KEYCLOAK_ISSUER;
      const { payload } = await jwtVerify(
        token,
        this.getJwks(),
        issuer ? { issuer } : undefined,
      );
      req.user = this.extractUser(payload);
      return true;
    } catch {
      throw new UnauthorizedException('Invalid or expired JWT token');
    }
  }

  private extractUser(payload: JWTPayload): AuthenticatedUser {
    const realmAccess = payload.realm_access as { roles?: string[] } | undefined;
    const roles = Array.isArray(realmAccess?.roles) ? realmAccess.roles : [];
    return {
      sub: String(payload.sub ?? ''),
      email: typeof payload.email === 'string' ? payload.email : undefined,
      preferredUsername:
        typeof payload.preferred_username === 'string'
          ? payload.preferred_username
          : undefined,
      roles,
    };
  }
}
