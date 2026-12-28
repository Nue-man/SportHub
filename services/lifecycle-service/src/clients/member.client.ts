import {
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ServiceTokenService } from '../common/service-token.service';

export interface MemberSummary {
  id: string;
  keycloakUserId: string;
  memberNumber: string;
  email: string;
  fullName: string | null;
}

@Injectable()
export class MemberClient {
  private readonly logger = new Logger(MemberClient.name);

  constructor(private readonly serviceToken: ServiceTokenService) {}

  async getMember(memberId: string, correlationId?: string): Promise<MemberSummary> {
    const baseUrl = process.env.MEMBER_SERVICE_URL;
    if (!baseUrl) {
      throw new ServiceUnavailableException('MEMBER_SERVICE_URL is not configured');
    }
    const token = await this.serviceToken.getAccessToken();
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    };
    if (correlationId) headers['X-Correlation-Id'] = correlationId;

    try {
      const res = await fetch(
        `${baseUrl.replace(/\/$/, '')}/internal/members/${encodeURIComponent(memberId)}`,
        { method: 'GET', headers, signal: AbortSignal.timeout(3_000) },
      );
      if (res.status === 404) {
        throw new NotFoundException('Member not found in member-service');
      }
      if (!res.ok) {
        this.logger.error(`member-service returned HTTP ${res.status}`);
        throw new ServiceUnavailableException('Member service unavailable');
      }
      return (await res.json()) as MemberSummary;
    } catch (err) {
      if (err instanceof NotFoundException || err instanceof ServiceUnavailableException) {
        throw err;
      }
      this.logger.error(`member-service unreachable: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Member service unavailable');
    }
  }
}
