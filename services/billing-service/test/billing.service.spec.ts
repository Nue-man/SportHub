import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { InvoicePurpose, InvoiceStatus } from '@prisma/client';
import { BillingService } from '../src/billing/billing.service';
import { InvoicePurposeDto } from '../src/billing/dto/billing.dto';
import { LifecycleClient } from '../src/clients/lifecycle.client';
import { PrismaService } from '../src/prisma/prisma.service';

const SPORTS = ['FOOTBALL', 'BASKETBALL', 'SWIMMING', 'GYM', 'TENNIS'];

function createInMemoryPrisma() {
  const plans: Array<Record<string, any>> = [
    {
      id: randomUUID(),
      code: 'BASIC',
      name: 'Basic',
      activityLimit: 1,
      monthlyPrice: 1000,
      currency: 'ETB',
      active: true,
      updatedAt: new Date(),
      planActivities: SPORTS.map((c) => ({ activityCode: c })),
    },
    {
      id: randomUUID(),
      code: 'STANDARD',
      name: 'Standard',
      activityLimit: 3,
      monthlyPrice: 2000,
      currency: 'ETB',
      active: true,
      updatedAt: new Date(),
      planActivities: SPORTS.map((c) => ({ activityCode: c })),
    },
    {
      id: randomUUID(),
      code: 'PREMIUM',
      name: 'Premium',
      activityLimit: 5,
      monthlyPrice: 3000,
      currency: 'ETB',
      active: true,
      updatedAt: new Date(),
      planActivities: SPORTS.map((c) => ({ activityCode: c })),
    },
  ];
  const invoices: Array<Record<string, any>> = [];

  const api: Record<string, any> = {
    activity: {
      findMany: jest.fn(async () => SPORTS.map((code) => ({ code, name: code, active: true }))),
    },
    membershipPlan: {
      findMany: jest.fn(async () => plans),
      findUnique: jest.fn(async ({ where }) => plans.find((p) => p.id === where.id) ?? null),
      update: jest.fn(async ({ where, data }) => {
        const p = plans.find((row) => row.id === where.id)!;
        Object.assign(p, data, { updatedAt: new Date() });
        return p;
      }),
    },
    invoice: {
      create: jest.fn(async ({ data }) => {
        const row = {
          id: randomUUID(),
          ...data,
          linkedPaymentId: null,
          linkedPeriodId: null,
          paidAt: null,
          createdAt: new Date(),
          plan: plans.find((p) => p.id === data.planId)!,
        };
        invoices.push(row);
        return row;
      }),
      findUnique: jest.fn(async ({ where }) => {
        const inv = invoices.find((i) => i.id === where.id);
        return inv ? { ...inv, plan: plans.find((p) => p.id === inv.planId)! } : null;
      }),
      findMany: jest.fn(async () => invoices),
      count: jest.fn(async () => invoices.length),
      update: jest.fn(async ({ where, data }) => {
        const inv = invoices.find((i) => i.id === where.id)!;
        Object.assign(inv, data);
        return { ...inv, plan: plans.find((p) => p.id === inv.planId)! };
      }),
    },
    $transaction: jest.fn(async (arg: any) => Promise.all(arg)),
    _store: { plans, invoices },
  };
  return api;
}

describe('BillingService (v3.0 monthly-only)', () => {
  let prisma: ReturnType<typeof createInMemoryPrisma>;
  let lifecycle: jest.Mocked<LifecycleClient>;
  let service: BillingService;

  beforeEach(() => {
    prisma = createInMemoryPrisma();
    lifecycle = {
      getMembershipSummary: jest.fn(),
    } as unknown as jest.Mocked<LifecycleClient>;
    service = new BillingService(prisma as unknown as PrismaService, lifecycle);
  });

  it('validates sport activity limits & invalid sport codes', async () => {
    const basic = prisma._store.plans.find((p: any) => p.code === 'BASIC')!;
    await expect(
      service.validatePlanSelection({
        planId: basic.id,
        selectedActivities: ['FOOTBALL', 'SWIMMING'],
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.validatePlanSelection({
        planId: basic.id,
        selectedActivities: ['CRICKET'],
      }),
    ).rejects.toThrow(BadRequestException);

    const ok = await service.validatePlanSelection({
      planId: basic.id,
      selectedActivities: ['swimming'],
    });
    expect(ok.selectedActivities).toEqual(['SWIMMING']);
  });

  it('creates INITIAL invoice with frozen price and selectedActivities snapshot', async () => {
    const std = prisma._store.plans.find((p: any) => p.code === 'STANDARD')!;
    lifecycle.getMembershipSummary.mockResolvedValueOnce({
      id: 'mem-1',
      memberId: 'm-1',
      status: 'AWAITING_PAYMENT',
      expiryDate: null,
    });

    const inv = await service.createInvoice({
      memberId: randomUUID(),
      membershipId: randomUUID(),
      planId: std.id,
      purpose: InvoicePurposeDto.INITIAL,
      selectedActivities: ['FOOTBALL', 'GYM', 'SWIMMING'],
    });

    expect(inv.amount).toBe(2000);
    expect(inv.selectedActivities).toEqual(['FOOTBALL', 'GYM', 'SWIMMING']);

    // Price edit later does NOT alter historical invoice
    await service.updatePlan(std.id, { monthlyPrice: 2500 });
    expect((await service.getInvoice(inv.id)).amount).toBe(2000);

    // purchase-details exposes selectedActivities for Lifecycle
    const details = await service.getPurchaseDetailsInternal(inv.id);
    expect(details.selectedActivities).toEqual(['FOOTBALL', 'GYM', 'SWIMMING']);

    // payable endpoint stays domain-agnostic (no plan/activity fields!)
    const payable = await service.getPayableInternal(inv.id);
    expect(payable.amount).toBe(2000);
    expect((payable as Record<string, unknown>).selectedActivities).toBeUndefined();
    expect((payable as Record<string, unknown>).planId).toBeUndefined();
  });

  it('enforces the 7-day renewal eligibility window', async () => {
    const basic = prisma._store.plans.find((p: any) => p.code === 'BASIC')!;
    const tenDaysLater = new Date(Date.now() + 10 * 86_400_000).toISOString();
    const fiveDaysLater = new Date(Date.now() + 5 * 86_400_000).toISOString();
    const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000).toISOString();

    // >7 days before expiry -> rejected
    lifecycle.getMembershipSummary.mockResolvedValueOnce({
      id: 'ms-1',
      memberId: 'm-1',
      status: 'ACTIVE',
      expiryDate: tenDaysLater,
    });
    await expect(
      service.createInvoice({
        memberId: randomUUID(),
        membershipId: randomUUID(),
        planId: basic.id,
        purpose: InvoicePurposeDto.RENEWAL,
        selectedActivities: ['GYM'],
      }),
    ).rejects.toThrow(ConflictException);

    // <=7 days before expiry -> allowed
    lifecycle.getMembershipSummary.mockResolvedValueOnce({
      id: 'ms-1',
      memberId: 'm-1',
      status: 'ACTIVE',
      expiryDate: fiveDaysLater,
    });
    const earlyInv = await service.createInvoice({
      memberId: randomUUID(),
      membershipId: randomUUID(),
      planId: basic.id,
      purpose: InvoicePurposeDto.RENEWAL,
      selectedActivities: ['GYM'],
    });
    expect(earlyInv.purpose).toBe(InvoicePurpose.RENEWAL);

    // After expiry -> allowed
    lifecycle.getMembershipSummary.mockResolvedValueOnce({
      id: 'ms-1',
      memberId: 'm-1',
      status: 'EXPIRED',
      expiryDate: twoDaysAgo,
    });
    const lateInv = await service.createInvoice({
      memberId: randomUUID(),
      membershipId: randomUUID(),
      planId: basic.id,
      purpose: InvoicePurposeDto.RENEWAL,
      selectedActivities: ['TENNIS'],
    });
    expect(lateInv.status).toBe(InvoiceStatus.PENDING);

    // TERMINATED -> rejected
    lifecycle.getMembershipSummary.mockResolvedValueOnce({
      id: 'ms-1',
      memberId: 'm-1',
      status: 'TERMINATED',
      expiryDate: twoDaysAgo,
    });
    await expect(
      service.createInvoice({
        memberId: randomUUID(),
        membershipId: randomUUID(),
        planId: basic.id,
        purpose: InvoicePurposeDto.RENEWAL,
        selectedActivities: ['GYM'],
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('marks invoice PAID idempotently and rejects conflicting paymentId', async () => {
    const basic = prisma._store.plans.find((p: any) => p.code === 'BASIC')!;
    lifecycle.getMembershipSummary.mockResolvedValueOnce({
      id: 'ms-1',
      memberId: 'm-1',
      status: 'AWAITING_PAYMENT',
      expiryDate: null,
    });
    const inv = await service.createInvoice({
      memberId: randomUUID(),
      membershipId: randomUUID(),
      planId: basic.id,
      purpose: InvoicePurposeDto.INITIAL,
      selectedActivities: ['FOOTBALL'],
    });

    const paymentId = randomUUID();
    const periodId = randomUUID();
    const first = await service.markPaidInternal(inv.id, { paymentId, periodId });
    expect(first.status).toBe('PAID');

    // Replay same paymentId/periodId -> idempotent 200
    const replay = await service.markPaidInternal(inv.id, { paymentId, periodId });
    expect(replay.linkedPeriodId).toBe(periodId);

    // Different paymentId -> 409 Conflict
    await expect(
      service.markPaidInternal(inv.id, { paymentId: randomUUID(), periodId }),
    ).rejects.toThrow(ConflictException);

    await expect(
      service.markPaidInternal(randomUUID(), { paymentId, periodId }),
    ).rejects.toThrow(NotFoundException);
  });
});
