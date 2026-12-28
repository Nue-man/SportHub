import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';

export interface ChapaInitInput {
  amount: number;
  currency: string;
  email: string;
  txRef: string;
  firstName?: string;
  lastName?: string;
  callbackUrl: string;
  returnUrl: string;
}

export interface ChapaVerifyResult {
  status: 'success' | 'failed' | 'pending';
  chapaRef: string | null;
  amount: number | null;
  currency: string | null;
}

/**
 * Chapa Sandbox API client (test mode ONLY — never real money).
 */
@Injectable()
export class ChapaClient {
  private readonly logger = new Logger(ChapaClient.name);

  private getBaseUrl(): string {
    return (process.env.CHAPA_BASE_URL ?? 'https://api.chapa.co').replace(/\/$/, '');
  }

  private getSecretKey(): string {
    const key = process.env.CHAPA_SECRET_KEY?.trim();
    if (!key) {
      throw new ServiceUnavailableException('CHAPA_SECRET_KEY is not configured');
    }
    return key;
  }

  async initializeTransaction(input: ChapaInitInput): Promise<{ checkoutUrl: string }> {
    const key = this.getSecretKey();
    try {
      const res = await fetch(`${this.getBaseUrl()}/v1/transaction/initialize`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: input.amount.toFixed(2),
          currency: input.currency,
          email: input.email,
          first_name: input.firstName ?? 'SportHub',
          last_name: input.lastName ?? 'Member',
          tx_ref: input.txRef,
          callback_url: input.callbackUrl,
          return_url: `${input.returnUrl}?tx_ref=${encodeURIComponent(input.txRef)}`,
        }),
        signal: AbortSignal.timeout(10_000),
      });

      const body = (await res.json().catch(() => ({}))) as {
        status?: string;
        message?: string;
        data?: { checkout_url?: string };
      };

      if (!res.ok || body.status !== 'success' || !body.data?.checkout_url) {
        this.logger.error(`Chapa initialize failed HTTP ${res.status}: ${body.message ?? 'unknown'}`);
        throw new BadGatewayException('Failed to initialize Chapa Sandbox checkout');
      }

      return { checkoutUrl: body.data.checkout_url };
    } catch (err) {
      if (err instanceof BadGatewayException || err instanceof ServiceUnavailableException) {
        throw err;
      }
      this.logger.error(`Chapa initialize unreachable: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Chapa Sandbox unreachable');
    }
  }

  async verifyTransaction(txRef: string): Promise<ChapaVerifyResult> {
    const key = this.getSecretKey();
    try {
      const res = await fetch(
        `${this.getBaseUrl()}/v1/transaction/verify/${encodeURIComponent(txRef)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${key}`,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(10_000),
        },
      );

      const body = (await res.json().catch(() => ({}))) as {
        status?: string;
        data?: {
          status?: string;
          reference?: string;
          amount?: number | string;
          currency?: string;
        };
      };

      if (!res.ok) {
        this.logger.error(`Chapa verify failed HTTP ${res.status} for txRef=${txRef}`);
        throw new BadGatewayException('Chapa Sandbox verification error');
      }

      const txStatus = String(body.data?.status ?? '').toLowerCase();
      const normalizedStatus =
        body.status === 'success' && txStatus === 'success'
          ? 'success'
          : txStatus === 'failed' || txStatus === 'cancelled'
            ? 'failed'
            : 'pending';

      return {
        status: normalizedStatus,
        chapaRef: body.data?.reference ?? null,
        amount:
          body.data?.amount !== undefined ? Number(body.data.amount) : null,
        currency: body.data?.currency ?? null,
      };
    } catch (err) {
      if (err instanceof BadGatewayException || err instanceof ServiceUnavailableException) {
        throw err;
      }
      this.logger.error(`Chapa verify unreachable: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Chapa Sandbox unreachable');
    }
  }

  verifyWebhookSignature(rawBody: string, signatureHeader?: string): boolean {
    const secret = process.env.CHAPA_WEBHOOK_SECRET?.trim();
    if (!secret || !signatureHeader) return false;

    const expectedHex = createHmac('sha256', secret)
      .update(rawBody, 'utf8')
      .digest('hex');

    const provided = Buffer.from(signatureHeader.trim().toLowerCase(), 'utf8');
    const expected = Buffer.from(expectedHex.toLowerCase(), 'utf8');
    if (provided.length !== expected.length) return false;
    return timingSafeEqual(provided, expected);
  }
}
