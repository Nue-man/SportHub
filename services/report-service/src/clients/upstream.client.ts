import { Injectable, Logger } from '@nestjs/common';
import { ServiceTokenService } from '../common/service-token.service';

export interface UpstreamDataset {
  members: Array<Record<string, any>>;
  memberships: Array<Record<string, any>>;
  plans: Array<Record<string, any>>;
  invoices: Array<Record<string, any>>;
  payments: Array<Record<string, any>>;
}

export interface FetchStatus {
  members: boolean;
  memberships: boolean;
  plans: boolean;
  invoices: boolean;
  payments: boolean;
}

@Injectable()
export class UpstreamClient {
  private readonly logger = new Logger(UpstreamClient.name);

  constructor(private readonly serviceToken: ServiceTokenService) {}

  private async getJson(
    url: string,
    requiresAuth: boolean,
    correlationId?: string,
  ): Promise<any> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (requiresAuth) {
      headers.Authorization = `Bearer ${await this.serviceToken.getAccessToken()}`;
    }
    if (correlationId) headers['X-Correlation-Id'] = correlationId;

    const res = await fetch(url, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(4_000),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${url}`);
    }
    return res.json();
  }

  private extractItems(data: any): Array<Record<string, any>> {
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.items)) return data.items;
    return [];
  }

  async fetchMembers(correlationId?: string): Promise<Array<Record<string, any>>> {
    const base = process.env.MEMBER_SERVICE_URL?.replace(/\/$/, '');
    if (!base) throw new Error('MEMBER_SERVICE_URL not configured');
    return this.extractItems(
      await this.getJson(`${base}/internal/members?limit=100`, true, correlationId),
    );
  }

  async fetchMemberships(correlationId?: string): Promise<Array<Record<string, any>>> {
    const base = process.env.LIFECYCLE_SERVICE_URL?.replace(/\/$/, '');
    if (!base) throw new Error('LIFECYCLE_SERVICE_URL not configured');
    return this.extractItems(
      await this.getJson(`${base}/internal/memberships?limit=100`, true, correlationId),
    );
  }

  async fetchPlans(correlationId?: string): Promise<Array<Record<string, any>>> {
    const base = process.env.BILLING_SERVICE_URL?.replace(/\/$/, '');
    if (!base) throw new Error('BILLING_SERVICE_URL not configured');
    return this.extractItems(await this.getJson(`${base}/plans`, false, correlationId));
  }

  async fetchInvoices(correlationId?: string): Promise<Array<Record<string, any>>> {
    const base = process.env.BILLING_SERVICE_URL?.replace(/\/$/, '');
    if (!base) throw new Error('BILLING_SERVICE_URL not configured');
    return this.extractItems(
      await this.getJson(`${base}/internal/invoices?limit=100`, true, correlationId),
    );
  }

  async fetchPayments(correlationId?: string): Promise<Array<Record<string, any>>> {
    const base = process.env.PAYMENT_SERVICE_URL?.replace(/\/$/, '');
    if (!base) throw new Error('PAYMENT_SERVICE_URL not configured');
    return this.extractItems(
      await this.getJson(`${base}/internal/payments?limit=100`, true, correlationId),
    );
  }

  async fetchAllBestEffort(
    correlationId?: string,
  ): Promise<{ data: Partial<UpstreamDataset>; status: FetchStatus }> {
    const [members, memberships, plans, invoices, payments] = await Promise.allSettled([
      this.fetchMembers(correlationId),
      this.fetchMemberships(correlationId),
      this.fetchPlans(correlationId),
      this.fetchInvoices(correlationId),
      this.fetchPayments(correlationId),
    ]);

    const status: FetchStatus = {
      members: members.status === 'fulfilled',
      memberships: memberships.status === 'fulfilled',
      plans: plans.status === 'fulfilled',
      invoices: invoices.status === 'fulfilled',
      payments: payments.status === 'fulfilled',
    };

    const data: Partial<UpstreamDataset> = {};
    if (members.status === 'fulfilled') data.members = members.value;
    else this.logger.warn(`Upstream members fetch failed: ${members.reason}`);

    if (memberships.status === 'fulfilled') data.memberships = memberships.value;
    else this.logger.warn(`Upstream memberships fetch failed: ${memberships.reason}`);

    if (plans.status === 'fulfilled') data.plans = plans.value;
    else this.logger.warn(`Upstream plans fetch failed: ${plans.reason}`);

    if (invoices.status === 'fulfilled') data.invoices = invoices.value;
    else this.logger.warn(`Upstream invoices fetch failed: ${invoices.reason}`);

    if (payments.status === 'fulfilled') data.payments = payments.value;
    else this.logger.warn(`Upstream payments fetch failed: ${payments.reason}`);

    return { data, status };
  }
}
