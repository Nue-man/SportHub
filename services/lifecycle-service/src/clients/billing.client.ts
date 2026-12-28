import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ServiceTokenService } from '../common/service-token.service';

export interface PlanValidationResult {
  valid: boolean;
  planId: string;
  planCode: string;
  activityLimit: number;
  selectedActivities: string[];
}

export interface InvoicePurchaseDetails {
  invoiceId: string;
  memberId: string;
  membershipId: string;
  planId: string;
  planCode: string;
  purpose: 'INITIAL' | 'RENEWAL';
  selectedActivities: string[];
  amount: number;
  currency: string;
  status: 'PENDING' | 'PAID' | 'CANCELLED';
}

@Injectable()
export class BillingClient {
  private readonly logger = new Logger(BillingClient.name);

  constructor(private readonly serviceToken: ServiceTokenService) {}

  private async authHeaders(correlationId?: string): Promise<Record<string, string>> {
    const token = await this.serviceToken.getAccessToken();
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (correlationId) headers['X-Correlation-Id'] = correlationId;
    return headers;
  }

  private getBaseUrl(): string {
    const baseUrl = process.env.BILLING_SERVICE_URL;
    if (!baseUrl) {
      throw new ServiceUnavailableException('BILLING_SERVICE_URL is not configured');
    }
    return baseUrl.replace(/\/$/, '');
  }

  async validatePlanSelection(
    planId: string,
    selectedActivities: string[],
    correlationId?: string,
  ): Promise<PlanValidationResult> {
    const headers = await this.authHeaders(correlationId);
    try {
      const res = await fetch(`${this.getBaseUrl()}/internal/plans/validate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ planId, selectedActivities }),
        signal: AbortSignal.timeout(4_000),
      });
      if (res.status === 400) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        throw new BadRequestException(body.message ?? 'Invalid plan or activity selection');
      }
      if (res.status === 404) {
        throw new NotFoundException('Membership plan not found in billing-service');
      }
      if (!res.ok) {
        this.logger.error(`billing-service validate returned HTTP ${res.status}`);
        throw new ServiceUnavailableException('Billing service unavailable');
      }
      return (await res.json()) as PlanValidationResult;
    } catch (err) {
      if (
        err instanceof BadRequestException ||
        err instanceof NotFoundException ||
        err instanceof ServiceUnavailableException
      ) {
        throw err;
      }
      this.logger.error(`billing-service unreachable: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Billing service unavailable');
    }
  }

  async getPurchaseDetails(
    invoiceId: string,
    correlationId?: string,
  ): Promise<InvoicePurchaseDetails> {
    const headers = await this.authHeaders(correlationId);
    try {
      const res = await fetch(
        `${this.getBaseUrl()}/internal/invoices/${encodeURIComponent(invoiceId)}/purchase-details`,
        { method: 'GET', headers, signal: AbortSignal.timeout(4_000) },
      );
      if (res.status === 404) {
        throw new NotFoundException('Invoice not found in billing-service');
      }
      if (!res.ok) {
        this.logger.error(`billing-service purchase-details returned HTTP ${res.status}`);
        throw new ServiceUnavailableException('Billing service unavailable');
      }
      return (await res.json()) as InvoicePurchaseDetails;
    } catch (err) {
      if (err instanceof NotFoundException || err instanceof ServiceUnavailableException) {
        throw err;
      }
      this.logger.error(`billing-service unreachable: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Billing service unavailable');
    }
  }

  async markInvoicePaid(
    invoiceId: string,
    paymentId: string,
    periodId: string,
    correlationId?: string,
  ): Promise<void> {
    const headers = await this.authHeaders(correlationId);
    try {
      const res = await fetch(
        `${this.getBaseUrl()}/internal/invoices/${encodeURIComponent(invoiceId)}/mark-paid`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ paymentId, periodId }),
          signal: AbortSignal.timeout(4_000),
        },
      );
      if (!res.ok) {
        this.logger.error(`billing-service mark-paid returned HTTP ${res.status}`);
        throw new ServiceUnavailableException('Billing service failed to mark invoice paid');
      }
    } catch (err) {
      if (err instanceof ServiceUnavailableException) throw err;
      this.logger.error(`billing-service mark-paid unreachable: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Billing service unavailable');
    }
  }
}
