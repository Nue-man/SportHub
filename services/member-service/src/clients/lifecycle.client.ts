import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ServiceTokenService } from '../common/service-token.service';

export interface LifecycleEntitlement {
  status: string;
  activityAllowed: boolean;
  expiryDate?: string | null;
}

/**
 * REST client for C2 lifecycle-service.
 * Always fails closed (503) if lifecycle-service is unavailable during QR verification.
 */
@Injectable()
export class LifecycleClient {
  private readonly logger = new Logger(LifecycleClient.name);

  constructor(private readonly serviceToken: ServiceTokenService) {}

  async checkEntitlement(
    memberId: string,
    activityCode: string,
    correlationId?: string,
  ): Promise<LifecycleEntitlement> {
    const baseUrl = process.env.LIFECYCLE_SERVICE_URL;
    if (!baseUrl) {
      throw new ServiceUnavailableException('LIFECYCLE_SERVICE_URL is not configured');
    }

    const token = await this.serviceToken.getAccessToken();
    const url = `${baseUrl.replace(/\/$/, '')}/internal/memberships/${encodeURIComponent(memberId)}/entitlement?activity=${encodeURIComponent(activityCode)}`;

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    };
    if (correlationId) headers['X-Correlation-Id'] = correlationId;

    try {
      const res = await fetch(url, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(3_000),
      });

      // Member exists in C1 but has no membership record yet -> NOT_ACTIVE
      if (res.status === 404) {
        return { status: 'PENDING_APPROVAL', activityAllowed: false, expiryDate: null };
      }

      if (!res.ok) {
        this.logger.error(`lifecycle-service entitlement returned HTTP ${res.status}`);
        throw new ServiceUnavailableException('Membership lifecycle service unavailable');
      }

      const data = (await res.json()) as {
        status?: string;
        activityAllowed?: boolean;
        allowed?: boolean;
        expiryDate?: string | null;
      };

      return {
        status: String(data.status ?? 'PENDING_APPROVAL'),
        activityAllowed: Boolean(data.activityAllowed ?? data.allowed ?? false),
        expiryDate: data.expiryDate ?? null,
      };
    } catch (err) {
      if (err instanceof ServiceUnavailableException) throw err;
      this.logger.error(
        `lifecycle-service unreachable during QR verification: ${(err as Error).message}`,
      );
      throw new ServiceUnavailableException('Membership lifecycle service unavailable');
    }
  }
}
