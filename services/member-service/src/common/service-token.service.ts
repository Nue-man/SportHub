import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
}

/**
 * Fetches and caches Keycloak OAuth2 Client Credentials JWT carrying INTERNAL_SERVICE role
 * for authenticated service-to-service REST calls.
 */
@Injectable()
export class ServiceTokenService {
  private readonly logger = new Logger(ServiceTokenService.name);
  private cache: CachedToken | null = null;

  async getAccessToken(): Promise<string> {
    const now = Date.now();
    // Refresh 30 seconds before expiry
    if (this.cache && now < this.cache.expiresAtMs - 30_000) {
      return this.cache.accessToken;
    }

    const tokenUrl = process.env.KEYCLOAK_TOKEN_URL;
    const clientId = process.env.KEYCLOAK_CLIENT_ID;
    const clientSecret = process.env.KEYCLOAK_CLIENT_SECRET;

    if (!tokenUrl || !clientId || !clientSecret) {
      throw new ServiceUnavailableException(
        'Service-to-service auth is not configured (KEYCLOAK_TOKEN_URL / CLIENT_ID / CLIENT_SECRET)',
      );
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
        this.logger.error(`Keycloak client_credentials failed with status ${res.status}`);
        throw new ServiceUnavailableException('Unable to obtain service access token');
      }

      const data = (await res.json()) as { access_token?: string; expires_in?: number };
      if (!data.access_token) {
        throw new ServiceUnavailableException('Keycloak response missing access_token');
      }

      const ttlSeconds = typeof data.expires_in === 'number' ? data.expires_in : 60;
      this.cache = {
        accessToken: data.access_token,
        expiresAtMs: now + ttlSeconds * 1_000,
      };
      return this.cache.accessToken;
    } catch (err) {
      if (err instanceof ServiceUnavailableException) throw err;
      this.logger.error(`Failed to contact Keycloak token endpoint: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Keycloak token endpoint unreachable');
    }
  }
}
