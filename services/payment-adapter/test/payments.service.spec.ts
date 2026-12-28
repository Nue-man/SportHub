import { createHmac, randomUUID } from 'node:crypto';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { ActivationStatus, PaymentStatus } from '@prisma/client';
import { BillingClient } from '../src/clients/billing.client';
import { ChapaClient } from '../src/clients/chapa.client';
import { LifecycleClient } from '../src/clients/lifecycle.client';
import { NotificationClient } from '../src/clients/notification.client';
import { FIXED_RETRY_DELAY_MS, PaymentsService } from '../src/payments/payments.service';
import { PrismaService } from '../src/prisma/prisma.service';

function createInMemoryPrisma() {
  const payments: Array<Record<string, any>> = [];
  const callbacks: Array<Record<string, any>> = [];
  const deliveries: Array<Record<string, any>> = [];

  const withDelivery = (p: any) =>
    p ? { ...p, activationDelivery: deliveries.find((d) => d.paymentId === p.id) ?? null } : null;

  const api: Record<string, any> = {
    payment: {
      findUnique: jest.fn(async ({ where }) => {
        const p = payments.find(
          (r) =>
            (where.id && r.id === where.id) ||
            (where.txRef && r.txRef === where.txRef) ||
            (where.idempotencyKey && r.idempotencyKey === where.idempotencyKey),
        );
        return withDelivery(p);
      }),
      create: jest.fn(async ({ data }) => {
        const row = {
          id: randomUUID(),
          chapaRef: null,
          verifiedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        payments.push(row);
        return withDelivery(row);
      }),
      update: jest.fn(async ({ where, data }) => {
        const row = payments.find((p) => p.id === where.id)!;
        Object.assign(row, data, { updatedAt: new Date() });
        return withDelivery(row);
      }),
      findMany: jest.fn(async () => payments.map(withDelivery)),
      count: jest.fn(async () => payments.length),
    },
    paymentCallback: {
      findUnique: jest.fn(async ({ where }) => callbacks.find((c) => c.payloadHash === where.payloadHash) ?? null),
      create: jest.fn(async ({ data }) => {
        const row = { id: randomUUID(), receivedAt: new Date(), ...data };
        callbacks.push(row);
        return row;
      }),
    },
    activationDelivery: {
      findUnique: jest.fn(async ({ where }) =>
        deliveries.find((d) => (where.id && d.id === where.id) || (where.paymentId && d.paymentId === where.paymentId)) ?? null,
      ),
      findMany: jest.fn(async ({ where }) =>
        deliveries.filter((d) => {
          if (where?.activationStatus?.in && !where.activationStatus.in.includes(d.activationStatus)) return false;
          if (typeof where?.activationStatus === 'string' && d.activationStatus !== where.activationStatus) return false;
          if (where?.nextRetryAt?.lte && d.nextRetryAt.getTime() > where.nextRetryAt.lte.getTime()) return false;
          return true;
        }),
      ),
      count: jest.fn(async () => deliveries.length),
      create: jest.fn(async ({ data }) => {
        const row = { id: randomUUID(), createdAt: new Date(), updatedAt: new Date(), lastAttemptAt: null, lastError: null, ...data };
        deliveries.push(row);
        return row;
      }),
      update: jest.fn(async ({ where, data }) => {
        const row = deliveries.find((d) => d.id === where.id)!;
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      }),
    },
    $transaction: jest.fn(async (arg: any) => (typeof arg === 'function' ? arg(api) : Promise.all(arg))),
    _store: { payments, callbacks, deliveries },
  };
  return api;
}

describe('PaymentsService (Chapa Sandbox + fixed 30s retry)', () => {
  const memberId = randomUUID();
  const membershipId = randomUUID();
  const invoiceId = randomUUID();
  const webhookSecret = 'test-chapa-webhook-secret';

  let prisma: ReturnType<typeof createInMemoryPrisma>;
  let chapa: ChapaClient;
  let billing: jest.Mocked<BillingClient>;
  let lifecycle: jest.Mocked<LifecycleClient>;
  let notif: jest.Mocked<NotificationClient>;
  let service: PaymentsService;

  beforeEach(() => {
    process.env.CHAPA_WEBHOOK_SECRET = webhookSecret;
    prisma = createInMemoryPrisma();
    chapa = new ChapaClient();
    jest.spyOn(chapa, 'initializeTransaction').mockResolvedValue({
      checkoutUrl: 'https://checkout.chapa.co/test/123',
    });
    jest.spyOn(chapa, 'verifyTransaction').mockResolvedValue({
      status: 'success',
      chapaRef: 'CHAPA-REF-1',
      amount: 2000,
      currency: 'ETB',
    });
    billing = {
      getPayableInvoice: jest.fn().mockResolvedValue({
        invoiceId,
        memberId,
        membershipId,
        amount: 2000,
        currency: 'ETB',
        status: 'PENDING',
      }),
    } as unknown as jest.Mocked<BillingClient>;
    lifecycle = {
      applyPayment: jest.fn().mockResolvedValue({ ok: true, retryable: false, statusCode: 200 }),
    } as unknown as jest.Mocked<LifecycleClient>;
    notif = { sendBestEffort: jest.fn().mockResolvedValue(undefined) } as unknown as jest.Mocked<NotificationClient>;

    service = new PaymentsService(
      prisma as unknown as PrismaService,
      chapa,
      billing,
      lifecycle,
      notif,
    );
  });

  it('initializes checkout idempotently without duplicating Chapa calls', async () => {
    const first = await service.initializePayment(
      { invoiceId, email: 'abebe@sporthub.local' },
      'init-key-1',
    );
    const replay = await service.initializePayment(
      { invoiceId, email: 'abebe@sporthub.local' },
      'init-key-1',
    );
    expect(replay.id).toBe(first.id);
    expect(chapa.initializeTransaction).toHaveBeenCalledTimes(1);
  });

  it('MANDATORY FAILURE SCENARIO: Lifecycle down -> Payment stays SUCCESS, fixed 30s retries -> max 5 FAILED_NEEDS_RETRY -> 1-click Retry recovers', async () => {
    const pay = await service.initializePayment(
      { invoiceId, email: 'sara@sporthub.local' },
      'init-key-retry',
    );

    // Simulate Lifecycle unavailable!
    lifecycle.applyPayment.mockResolvedValue({
      ok: false,
      retryable: true,
      statusCode: 503,
      error: 'HTTP 503: lifecycle down',
    });

    const beforeVerify = Date.now();
    const afterVerify = await service.verifyPayment(pay.id);
    expect(afterVerify.status).toBe(PaymentStatus.SUCCESS); // NEVER reverted!
    expect(afterVerify.activationDelivery?.activationStatus).toBe(ActivationStatus.RETRYING);
    expect(afterVerify.activationDelivery?.attemptCount).toBe(1);

    // Confirm delivery record is domain-agnostic (NO plan/activity fields!)
    const delivery = prisma._store.deliveries[0];
    expect(delivery.selectedActivities).toBeUndefined();
    expect(delivery.planId).toBeUndefined();
    expect(delivery.billingSyncStatus).toBeUndefined();
    expect(delivery.nextRetryAt.getTime()).toBeGreaterThanOrEqual(
      beforeVerify + FIXED_RETRY_DELAY_MS - 1000,
    );

    // Run 4 more ticks (attempts 2..5) -> transitions to FAILED_NEEDS_RETRY + Admin alert
    for (let i = 0; i < 4; i++) {
      delivery.nextRetryAt = new Date(Date.now() - 1_000);
      await service.processPendingActivations();
    }
    expect(delivery.attemptCount).toBe(5);
    expect(delivery.activationStatus).toBe(ActivationStatus.FAILED_NEEDS_RETRY);
    expect(notif.sendBestEffort).toHaveBeenCalledTimes(1);

    // Lifecycle recovers -> Admin clicks 1-click Retry activation using SAME idempotency key
    const origIdemKey = delivery.idempotencyKey;
    lifecycle.applyPayment.mockResolvedValueOnce({ ok: true, retryable: false, statusCode: 200 });
    const recovered = await service.retryActivation(delivery.id);
    expect(recovered.activationStatus).toBe(ActivationStatus.DELIVERED);
    expect(lifecycle.applyPayment).toHaveBeenLastCalledWith(
      membershipId,
      { paymentId: pay.id, invoiceId },
      origIdemKey,
      undefined,
    );
  });

  it('rejects invalid webhook signatures, deduplicates valid webhooks, and blocks amount mismatch', async () => {
    const pay = await service.initializePayment(
      { invoiceId, email: 'dawit@sporthub.local' },
      'init-key-wh',
    );
    const rawBody = JSON.stringify({ tx_ref: pay.txRef, status: 'success' });
    const validSig = createHmac('sha256', webhookSecret).update(rawBody).digest('hex');

    await expect(
      service.handleChapaWebhook(rawBody, 'wrong-sig', { tx_ref: pay.txRef }),
    ).rejects.toThrow(UnauthorizedException);

    const first = await service.handleChapaWebhook(rawBody, validSig, { tx_ref: pay.txRef });
    expect(first.duplicate).toBe(false);
    expect(prisma._store.deliveries).toHaveLength(1);

    const dup = await service.handleChapaWebhook(rawBody, validSig, { tx_ref: pay.txRef });
    expect(dup.duplicate).toBe(true);
    expect(prisma._store.deliveries).toHaveLength(1);

    // Amount mismatch test on a fresh payment
    const pay2 = await service.initializePayment(
      { invoiceId, email: 'dawit@sporthub.local' },
      'init-key-mismatch',
    );
    jest.spyOn(chapa, 'verifyTransaction').mockResolvedValueOnce({
      status: 'success',
      chapaRef: 'CHAPA-BAD',
      amount: 100, // underpaid!
      currency: 'ETB',
    });
    await expect(service.verifyPayment(pay2.id)).rejects.toThrow(ConflictException);
  });
});
