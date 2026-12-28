import { randomUUID } from 'node:crypto';
import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { ApplicationStatus, ExitRequestStatus, MembershipStatus } from '@prisma/client';
import { AppRole, AuthenticatedUser } from '../src/auth/roles';
import { BillingClient } from '../src/clients/billing.client';
import { MemberClient } from '../src/clients/member.client';
import { NotificationClient } from '../src/clients/notification.client';
import { ExitDecisionDto } from '../src/lifecycle/dto/lifecycle.dto';
import { LifecycleService } from '../src/lifecycle/lifecycle.service';
import { PrismaService } from '../src/prisma/prisma.service';

const DAY_MS = 86_400_000;

function createInMemoryPrisma() {
  const applications: Array<Record<string, any>> = [];
  const memberships: Array<Record<string, any>> = [];
  const periods: Array<Record<string, any>> = [];
  const exits: Array<Record<string, any>> = [];
  const idempotencyKeys: Array<Record<string, any>> = [];
  const reminders: Array<Record<string, any>> = [];

  const api: Record<string, any> = {
    membershipApplication: {
      create: jest.fn(async ({ data }) => {
        const row = { id: randomUUID(), ...data, approvedBy: null, approvedAt: null, rejectionReason: null, createdAt: new Date(), updatedAt: new Date() };
        applications.push(row);
        return row;
      }),
      findUnique: jest.fn(async ({ where }) => applications.find((a) => a.id === where.id) ?? null),
      findMany: jest.fn(async () => applications),
      count: jest.fn(async () => applications.length),
      update: jest.fn(async ({ where, data }) => {
        const row = applications.find((a) => a.id === where.id)!;
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      }),
    },
    membership: {
      create: jest.fn(async ({ data }) => {
        const row = {
          id: randomUUID(),
          currentPeriodId: null,
          approvedBy: null, approvedAt: null,
          suspendedBy: null, suspendedAt: null, suspensionReason: null,
          terminatedBy: null, terminatedAt: null, terminationReason: null,
          createdAt: new Date(), updatedAt: new Date(),
          ...data,
        };
        memberships.push(row);
        return row;
      }),
      findUnique: jest.fn(async ({ where }) =>
        memberships.find((m) => (where.id && m.id === where.id) || (where.memberId && m.memberId === where.memberId)) ?? null,
      ),
      findMany: jest.fn(async ({ where }) =>
        memberships
          .filter((m) => !where?.status?.in || where.status.in.includes(m.status))
          .map((m) => ({
            ...m,
            periods: periods.filter((p) => p.membershipId === m.id).sort((a, b) => b.expiryDate.getTime() - a.expiryDate.getTime()),
          })),
      ),
      count: jest.fn(async () => memberships.length),
      update: jest.fn(async ({ where, data }) => {
        const row = memberships.find((m) => (where.id && m.id === where.id) || (where.memberId && m.memberId === where.memberId))!;
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      }),
    },
    membershipPeriod: {
      create: jest.fn(async ({ data }) => {
        const row = { id: randomUUID(), ...data, createdAt: new Date() };
        periods.push(row);
        return row;
      }),
      findUnique: jest.fn(async ({ where }) => periods.find((p) => p.id === where.id) ?? null),
      findFirst: jest.fn(async ({ where }) =>
        periods.filter((p) => p.membershipId === where.membershipId).sort((a, b) => b.expiryDate.getTime() - a.expiryDate.getTime())[0] ?? null,
      ),
      findMany: jest.fn(async ({ where }) => periods.filter((p) => p.membershipId === where.membershipId)),
    },
    exitRequest: {
      create: jest.fn(async ({ data }) => {
        const row = { id: randomUUID(), ...data, decidedBy: null, decidedAt: null, createdAt: new Date() };
        exits.push(row);
        return row;
      }),
      findUnique: jest.fn(async ({ where }) => exits.find((e) => e.id === where.id) ?? null),
      findFirst: jest.fn(async ({ where }) =>
        exits.find((e) => e.membershipId === where.membershipId && e.status === where.status) ?? null,
      ),
      findMany: jest.fn(async () => exits),
      count: jest.fn(async () => exits.length),
      update: jest.fn(async ({ where, data }) => {
        const row = exits.find((e) => e.id === where.id)!;
        Object.assign(row, data);
        return row;
      }),
    },
    idempotencyKey: {
      findUnique: jest.fn(async ({ where }) => idempotencyKeys.find((k) => k.key === where.key) ?? null),
      create: jest.fn(async ({ data }) => {
        idempotencyKeys.push(data);
        return data;
      }),
    },
    reminderDispatchLog: {
      findUnique: jest.fn(async ({ where }) => {
        const u = where.membershipId_daysBefore_targetExpiryDate;
        return (
          reminders.find(
            (r) =>
              r.membershipId === u.membershipId &&
              r.daysBefore === u.daysBefore &&
              r.targetExpiryDate.getTime() === u.targetExpiryDate.getTime(),
          ) ?? null
        );
      }),
      create: jest.fn(async ({ data }) => {
        const row = { id: randomUUID(), ...data, sentAt: new Date() };
        reminders.push(row);
        return row;
      }),
    },
    $transaction: jest.fn(async (arg: any) => (typeof arg === 'function' ? arg(api) : Promise.all(arg))),
    _store: { applications, memberships, periods, exits, idempotencyKeys, reminders },
  };
  return api;
}

describe('LifecycleService (v3.0 rules)', () => {
  const admin: AuthenticatedUser = { sub: 'admin-1', roles: [AppRole.ADMIN] };
  const memberId = randomUUID();
  const planId = randomUUID();
  const invoiceId = randomUUID();
  const paymentId = randomUUID();

  let prisma: ReturnType<typeof createInMemoryPrisma>;
  let memberClient: jest.Mocked<MemberClient>;
  let billingClient: jest.Mocked<BillingClient>;
  let notifClient: jest.Mocked<NotificationClient>;
  let service: LifecycleService;

  beforeEach(() => {
    prisma = createInMemoryPrisma();
    memberClient = {
      getMember: jest.fn().mockResolvedValue({
        id: memberId,
        keycloakUserId: 'kc-1',
        memberNumber: 'SH-2026-AAAAAA',
        email: 'abebe@sporthub.local',
        fullName: 'Abebe',
      }),
    } as unknown as jest.Mocked<MemberClient>;
    billingClient = {
      validatePlanSelection: jest.fn().mockResolvedValue({
        valid: true,
        planId,
        planCode: 'STANDARD',
        activityLimit: 3,
        selectedActivities: ['FOOTBALL', 'SWIMMING'],
      }),
      getPurchaseDetails: jest.fn(),
      markInvoicePaid: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<BillingClient>;
    notifClient = {
      sendBestEffort: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<NotificationClient>;

    service = new LifecycleService(
      prisma as unknown as PrismaService,
      memberClient,
      billingClient,
      notifClient,
    );
  });

  async function setupActiveMembership() {
    const { application, membership } = await service.submitApplication({
      memberId,
      planId,
      selectedActivities: ['FOOTBALL', 'SWIMMING'],
    });
    expect(application.status).toBe(ApplicationStatus.PENDING_APPROVAL);
    expect(membership.status).toBe(MembershipStatus.PENDING_APPROVAL);

    await service.approveApplication(application.id, admin);
    expect(prisma._store.memberships[0].approvedBy).toBe(admin.sub);
    expect(prisma._store.memberships[0].approvedAt).toBeInstanceOf(Date);
    expect(prisma._store.memberships[0].status).toBe(MembershipStatus.AWAITING_PAYMENT);

    billingClient.getPurchaseDetails.mockResolvedValueOnce({
      invoiceId,
      memberId,
      membershipId: membership.id,
      planId,
      planCode: 'STANDARD',
      purpose: 'INITIAL',
      selectedActivities: ['FOOTBALL', 'SWIMMING'],
      amount: 2000,
      currency: 'ETB',
      status: 'PENDING',
    });

    const applied = await service.applyPaymentInternal(membership.id, 'idem-init-1', {
      paymentId,
      invoiceId,
    });
    return { membershipId: membership.id, applied: applied as any };
  }

  it('applies INITIAL payment idempotently and calls Billing mark-paid', async () => {
    const { membershipId, applied } = await setupActiveMembership();
    expect(applied.status).toBe('ACTIVE');
    expect(billingClient.markInvoicePaid).toHaveBeenCalledWith(
      invoiceId,
      paymentId,
      applied.periodId,
      undefined,
    );

    // Replay same Idempotency-Key -> ZERO duplicate period created!
    const replay = (await service.applyPaymentInternal(membershipId, 'idem-init-1', {
      paymentId,
      invoiceId,
    })) as any;
    expect(replay.periodId).toBe(applied.periodId);
    expect(prisma._store.periods).toHaveLength(1);
  });

  it('propagates 503 if Billing is down on mark-paid so Payment retries safely', async () => {
    const { application, membership } = await service.submitApplication({
      memberId,
      planId,
      selectedActivities: ['FOOTBALL'],
    });
    await service.approveApplication(application.id, admin);
    billingClient.getPurchaseDetails.mockResolvedValueOnce({
      invoiceId,
      memberId,
      membershipId: membership.id,
      planId,
      planCode: 'BASIC',
      purpose: 'INITIAL',
      selectedActivities: ['FOOTBALL'],
      amount: 1000,
      currency: 'ETB',
      status: 'PENDING',
    });
    billingClient.markInvoicePaid.mockRejectedValueOnce(new ServiceUnavailableException('billing down'));

    await expect(
      service.applyPaymentInternal(membership.id, 'idem-retry-1', { paymentId, invoiceId }),
    ).rejects.toThrow(ServiceUnavailableException);

    // When Billing comes back, replay succeeds with exact same single period!
    billingClient.markInvoicePaid.mockResolvedValueOnce(undefined);
    await service.applyPaymentInternal(membership.id, 'idem-retry-1', { paymentId, invoiceId });
    expect(prisma._store.periods).toHaveLength(1);
  });

  it('enforces 7-day renewal window, extends expiry on early renewal, and restarts on late renewal', async () => {
    const { membershipId } = await setupActiveMembership();
    const period = prisma._store.periods[0];

    // 20 days remaining -> >7d window -> rejected
    billingClient.getPurchaseDetails.mockResolvedValueOnce({
      invoiceId: randomUUID(), memberId, membershipId, planId, planCode: 'STANDARD',
      purpose: 'RENEWAL', selectedActivities: ['FOOTBALL', 'SWIMMING'],
      amount: 2000, currency: 'ETB', status: 'PENDING',
    });
    await expect(
      service.applyPaymentInternal(membershipId, 'idem-too-early', {
        paymentId: randomUUID(), invoiceId: randomUUID(),
      }),
    ).rejects.toThrow(ConflictException);

    // Move expiry to 3 days from now -> early renewal extends expiryDate by +30d!
    const nearExpiry = new Date(Date.now() + 3 * DAY_MS);
    period.expiryDate = nearExpiry;
    billingClient.getPurchaseDetails.mockResolvedValueOnce({
      invoiceId: randomUUID(), memberId, membershipId, planId, planCode: 'STANDARD',
      purpose: 'RENEWAL', selectedActivities: ['FOOTBALL', 'SWIMMING'],
      amount: 2000, currency: 'ETB', status: 'PENDING',
    });
    const early = (await service.applyPaymentInternal(membershipId, 'idem-early', {
      paymentId: randomUUID(), invoiceId: randomUUID(),
    })) as any;
    expect(new Date(early.expiryDate).getTime()).toBeCloseTo(nearExpiry.getTime() + 30 * DAY_MS, -3);

    // Move expiry to 5 days ago -> late renewal starts from payment date (+30d from now)
    prisma._store.periods[1].expiryDate = new Date(Date.now() - 5 * DAY_MS);
    const before = Date.now();
    billingClient.getPurchaseDetails.mockResolvedValueOnce({
      invoiceId: randomUUID(), memberId, membershipId, planId, planCode: 'STANDARD',
      purpose: 'RENEWAL', selectedActivities: ['GYM'],
      amount: 2000, currency: 'ETB', status: 'PENDING',
    });
    const late = (await service.applyPaymentInternal(membershipId, 'idem-late', {
      paymentId: randomUUID(), invoiceId: randomUUID(),
    })) as any;
    expect(new Date(late.startDate).getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(new Date(late.expiryDate).getTime()).toBeGreaterThanOrEqual(before + 30 * DAY_MS - 1000);
  });

  it('keeps suspended member SUSPENDED on renewal and restores access without moving dates on reactivation', async () => {
    const { membershipId } = await setupActiveMembership();
    const originalExpiry = new Date(Date.now() + 4 * DAY_MS);
    prisma._store.periods[0].expiryDate = originalExpiry;

    await service.suspendMembership(membershipId, 'Rule violation at pool', admin);
    expect(prisma._store.memberships[0].status).toBe(MembershipStatus.SUSPENDED);
    expect(prisma._store.memberships[0].suspendedBy).toBe(admin.sub);

    // Pay renewal within 7-day window while suspended
    billingClient.getPurchaseDetails.mockResolvedValueOnce({
      invoiceId: randomUUID(), memberId, membershipId, planId, planCode: 'STANDARD',
      purpose: 'RENEWAL', selectedActivities: ['FOOTBALL', 'SWIMMING'],
      amount: 2000, currency: 'ETB', status: 'PENDING',
    });
    const renewed = (await service.applyPaymentInternal(membershipId, 'idem-susp-renew', {
      paymentId: randomUUID(), invoiceId: randomUUID(),
    })) as any;
    expect(renewed.status).toBe('SUSPENDED'); // MUST NOT auto-reactivate!
    const expectedExpiry = new Date(originalExpiry.getTime() + 30 * DAY_MS);

    // Reactivate restores ACTIVE WITHOUT moving expiryDate!
    const reactivated = await service.reactivateMembership(membershipId);
    expect(reactivated.status).toBe(MembershipStatus.ACTIVE);
    expect(reactivated.expiryDate.getTime()).toBeCloseTo(expectedExpiry.getTime(), -3);
  });

  it('handles exit request (keeps access while pending) and termination with forfeiture note', async () => {
    const { membershipId } = await setupActiveMembership();
    const exit = await service.submitExitRequest({ membershipId, reason: 'Moving away' });
    expect(exit.status).toBe(ExitRequestStatus.EXIT_PENDING);
    expect(prisma._store.memberships[0].status).toBe(MembershipStatus.ACTIVE);

    // Reject exit -> stays ACTIVE
    await service.decideExitRequest(exit.id, ExitDecisionDto.REJECT, admin);
    expect(prisma._store.memberships[0].status).toBe(MembershipStatus.ACTIVE);

    // Direct terminate -> TERMINATED + minimal who/when + forfeiture note + irreversible
    const term = await service.terminateMembership(membershipId, 'Confirmed exit', admin);
    expect(term.status).toBe(MembershipStatus.TERMINATED);
    expect(term.terminatedBy).toBe(admin.sub);
    expect(term.forfeitureNote).toContain('forfeited');

    await expect(service.reactivateMembership(membershipId)).rejects.toThrow(ConflictException);
  });

  it('runs entitlement live expiry check and deduplicates T-7/T-3/T-0 reminders', async () => {
    await setupActiveMembership();
    const now = new Date('2027-01-10T08:00:00Z');
    prisma._store.periods[0].expiryDate = new Date('2027-01-17T12:00:00Z'); // exactly T-7

    const okEnt = await service.getEntitlementInternal(memberId, 'SWIMMING');
    expect(okEnt.status).toBe('ACTIVE');
    expect(okEnt.activityAllowed).toBe(true);
    const badEnt = await service.getEntitlementInternal(memberId, 'TENNIS');
    expect(badEnt.activityAllowed).toBe(false);

    const run1 = await service.runRenewalReminders(now);
    const run2 = await service.runRenewalReminders(now);
    expect(run1.sent).toBe(1);
    expect(run2.sent).toBe(0);
    expect(run2.skippedDuplicates).toBe(1);

    // Simulate expiry -> live entitlement returns EXPIRED immediately!
    prisma._store.periods[0].expiryDate = new Date(Date.now() - 60_000);
    expect((await service.getEntitlementInternal(memberId, 'SWIMMING')).status).toBe('EXPIRED');
    const cron = await service.expireOverdueMemberships();
    expect(cron.expiredCount).toBe(1);
  });
});
