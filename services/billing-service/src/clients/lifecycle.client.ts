import {
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ServiceTokenService } from '../common/service-token.service';

export interface LifecycleMembershipSummary {
  id: string;
  memberId: string;
  status: string;
  expiryDate: string | null;
}

@Injectable()
export class LifecycleClient {
  private readonly logger = new Logger(LifecycleClient.name);

  constructor(private readonly serviceToken: ServiceTokenService) {}

  async getMembershipSummary(
    membershipId: string,
    correlationId?: string,
  ): Promise<LifecycleMembershipSummary> {
    const baseUrl = process.env.LIFECYCLE_SERVICE_URL;
    if (!baseUrl) {
      throw new ServiceUnavailableException('LIFECYCLE_SERVICE_URL is not configured');
    }

    const token = await this.serviceToken.getAccessToken();
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    };
    if (correlationId) headers['X-Correlation-Id'] = correlationId;

    try {
      const res = await fetch(
        `${baseUrl.replace(/\/$/, '')}/internal/memberships/${encodeURIComponent(membershipId)}/summary`,
        { method: 'GET', headers, signal: AbortSignal.timeout(3_000) },
      );

      if (res.status === 404) {
        throw new NotFoundException('Membership not found in lifecycle-service');
      }
      if (!res.ok) {
        this.logger.error(`lifecycle-service summary returned HTTP ${res.status}`);
        throw new ServiceUnavailableException('Lifecycle service unavailable');
      }

      const data = (await res.json()) as Partial<LifecycleMembershipSummary>;
      return {
        id: String(data.id ?? membershipId),
        memberId: String(data.memberId ?? ''),
        status: String(data.status ?? ''),
        expiryDate: data.expiryDate ?? null,
      };
    } catch (err) {
      if (
        err instanceof NotFoundException ||
        err instanceof ServiceUnavailableException
      ) {
        throw err;
      }
      this.logger.error(`lifecycle-service unreachable: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Lifecycle service unavailable');
    }
  }
}
