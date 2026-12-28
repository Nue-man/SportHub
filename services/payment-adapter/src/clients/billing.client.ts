import {
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ServiceTokenService } from '../common/service-token.service';

export interface PayableInvoice {
  invoiceId: string;
  memberId: string;
  membershipId: string;
  amount: number;
  currency: string;
  status: string;
}

/**
 * Domain-agnostic Billing client: reads ONLY payable amount/currency/status at checkout init.
 * Never reads plans or activities, and never calls mark-paid (Lifecycle owns that).
 */
@Injectable()
export class BillingClient {
  private readonly logger = new Logger(BillingClient.name);

  constructor(private readonly serviceToken: ServiceTokenService) {}

  async getPayableInvoice(
    invoiceId: string,
    correlationId?: string,
  ): Promise<PayableInvoice> {
    const baseUrl = process.env.BILLING_SERVICE_URL;
    if (!baseUrl) {
      throw new ServiceUnavailableException('BILLING_SERVICE_URL is not configured');
    }
    const token = await this.serviceToken.getAccessToken();
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    };
    if (correlationId) headers['X-Correlation-Id'] = correlationId;

    try {
      const res = await fetch(
        `${baseUrl.replace(/\/$/, '')}/internal/invoices/${encodeURIComponent(invoiceId)}/payable`,
        { method: 'GET', headers, signal: AbortSignal.timeout(4_000) },
      );
      if (res.status === 404) {
        throw new NotFoundException('Invoice not found in billing-service');
      }
      if (!res.ok) {
        this.logger.error(`billing-service payable returned HTTP ${res.status}`);
        throw new ServiceUnavailableException('Billing service unavailable');
      }
      return (await res.json()) as PayableInvoice;
    } catch (err) {
      if (err instanceof NotFoundException || err instanceof ServiceUnavailableException) {
        throw err;
      }
      this.logger.error(`billing-service unreachable: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Billing service unavailable');
    }
  }
}
