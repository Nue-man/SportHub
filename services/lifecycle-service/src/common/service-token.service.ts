import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
}

@Injectable()
export class ServiceTokenService {
  private readonly logger = new Logger(ServiceTokenService.name);
  private cache: CachedToken | null = null;

  async getAccessToken(): Promise<string> {
    const now = Date.now();
    if (this.cache && now < this.cache.expiresAtMs - 30_000) {
      return this.cache.accessToken;
    }

    const tokenUrl = process.env.KEYCLOAK_TOKEN_URL;
    const clientId = process.env.KEYCLOAK_CLIENT_ID;
    const clientSecret = process.env.KEYCLOAK_CLIENT_SECRET;
    if (!tokenUrl || !clientId || !clientSecret) {
      throw new ServiceUnavailableException('Service-to-service auth is not configured');
    }

    try {
      const body = new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: clientId,
        client_secret: clientSecret,
      });
      const res = await fetch(tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
        signal: AbortSignal.timeout(3_000),
      });
      if (!res.ok) {
        this.logger.error(`Keycloak client_credentials returned HTTP ${res.status}`);
        throw new ServiceUnavailableException('Unable to obtain service access token');
      }
      const data = (await res.json()) as { access_token?: string; expires_in?: number };
      if (!data.access_token) {
        throw new ServiceUnavailableException('Keycloak response missing access_token');
      }
      const ttl = typeof data.expires_in === 'number' ? data.expires_in : 60;
      this.cache = { accessToken: data.access_token, expiresAtMs: now + ttl * 1_000 };
      return this.cache.accessToken;
    } catch (err) {
      if (err instanceof ServiceUnavailableException) throw err;
      this.logger.error(`Keycloak token endpoint unreachable: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Keycloak token endpoint unreachable');
    }
  }
}
