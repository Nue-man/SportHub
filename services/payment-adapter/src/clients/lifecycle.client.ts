import { Injectable, Logger } from '@nestjs/common';
import { ServiceTokenService } from '../common/service-token.service';

export interface ApplyPaymentOutcome {
  ok: boolean;
  retryable: boolean;
  statusCode?: number;
  error?: string;
}

/**
 * REST client calling C2 lifecycle-service with Idempotency-Key.
 * Sends ONLY paymentId and invoiceId — zero plan/activity knowledge!
 */
@Injectable()
export class LifecycleClient {
  private readonly logger = new Logger(LifecycleClient.name);

  constructor(private readonly serviceToken: ServiceTokenService) {}

  async applyPayment(
    membershipId: string,
    payload: { paymentId: string; invoiceId: string },
    idempotencyKey: string,
    correlationId?: string,
  ): Promise<ApplyPaymentOutcome> {
    const baseUrl = process.env.LIFECYCLE_SERVICE_URL;
    if (!baseUrl) {
      return { ok: false, retryable: true, error: 'LIFECYCLE_SERVICE_URL not configured' };
    }

    try {
      const token = await this.serviceToken.getAccessToken();
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      };
      if (correlationId) headers['X-Correlation-Id'] = correlationId;

      const res = await fetch(
        `${baseUrl.replace(/\/$/, '')}/internal/memberships/${encodeURIComponent(membershipId)}/apply-payment`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(5_000),
        },
      );

      if (res.ok) {
        return { ok: true, retryable: false, statusCode: res.status };
      }

      const body = await res.text().catch(() => '');
      const retryable = res.status >= 500 || res.status === 408 || res.status === 429;
      this.logger.warn(
        `lifecycle-service apply-payment HTTP ${res.status} (retryable=${retryable}) membershipId=${membershipId}`,
      );
      return {
        ok: false,
        retryable,
        statusCode: res.status,
        error: `HTTP ${res.status}${body ? `: ${body.slice(0, 200)}` : ''}`,
      };
    } catch (err) {
      const message = (err as Error).message || 'Network error';
      this.logger.warn(`lifecycle-service unreachable: ${message}`);
      return { ok: false, retryable: true, error: message };
    }
  }
}
