import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  ApplicationStatus,
  ExitRequestStatus,
  MembershipStatus,
  PeriodType,
  Prisma,
} from '@prisma/client';
import { AppRole, AuthenticatedUser } from '../auth/roles';
import { BillingClient } from '../clients/billing.client';
import { MemberClient } from '../clients/member.client';
import { NotificationClient } from '../clients/notification.client';
import { PrismaService } from '../prisma/prisma.service';
import {
  ApplyPaymentDto,
  CreateApplicationDto,
  CreateExitRequestDto,
  ExitDecisionDto,
  ListQueryDto,
} from './dto/lifecycle.dto';

const DAY_MS = 24 * 60 * 60 * 1_000;
const MONTH_MS = 30 * DAY_MS;
const SEVEN_DAYS_MS = 7 * DAY_MS;
const FORFEITURE_NOTE =
  'Remaining paid membership time is forfeited unless refunded manually by an Admin.';
const REMINDER_DAYS = [7, 3, 0] as const;

@Injectable()
export class LifecycleService {
  private readonly logger = new Logger(LifecycleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly memberClient: MemberClient,
    private readonly billingClient: BillingClient,
    private readonly notificationClient: NotificationClient,
  ) {}

  private async notifyMemberBestEffort(
    memberId: string,
    eventType: string,
    subject: string,
    body: string,
    correlationId?: string,
  ) {
    try {
      const member = await this.memberClient.getMember(memberId, correlationId);
      await this.notificationClient.sendBestEffort(
        {
          recipientUserId: member.keycloakUserId,
          recipientEmail: member.email,
          eventType,
          subject,
          body,
          channels: ['EMAIL', 'IN_APP'],
        },
        correlationId,
      );
    } catch (err) {
      this.logger.warn(
        `Skipped notification event=${eventType} memberId=${memberId}: ${(err as Error).message}`,
      );
    }
  }

  async submitApplication(dto: CreateApplicationDto, correlationId?: string) {
    // Confirm member exists in C1 and validate plan + activity quota in C3
    const member = await this.memberClient.getMember(dto.memberId, correlationId);
    const validated = await this.billingClient.validatePlanSelection(
      dto.planId,
      dto.selectedActivities,
      correlationId,
    );

    const existingMembership = await this.prisma.membership.findUnique({
      where: { memberId: dto.memberId },
    });

    if (
      existingMembership &&
      ['PENDING_APPROVAL', 'AWAITING_PAYMENT', 'ACTIVE', 'SUSPENDED'].includes(
        existingMembership.status,
      )
    ) {
      throw new ConflictException(
        `Cannot submit a new application while membership status is ${existingMembership.status}`,
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const membership = existingMembership
        ? await tx.membership.update({
            where: { id: existingMembership.id },
            data: { status: MembershipStatus.PENDING_APPROVAL },
          })
        : await tx.membership.create({
            data: {
              memberId: dto.memberId,
              status: MembershipStatus.PENDING_APPROVAL,
            },
          });

      const application = await tx.membershipApplication.create({
        data: {
          memberId: dto.memberId,
          planId: validated.planId,
          selectedActivities: validated.selectedActivities,
          status: ApplicationStatus.PENDING_APPROVAL,
        },
      });

      return { application, membership };
    });

    await this.notificationClient.sendBestEffort(
      {
        recipientUserId: member.keycloakUserId,
        recipientEmail: member.email,
        eventType: 'APPLICATION_SUBMITTED',
        subject: 'SportHub Application Received',
        body: `Your monthly ${validated.planCode} application (${validated.selectedActivities.join(', ')}) is pending admin approval.`,
        channels: ['EMAIL', 'IN_APP'],
      },
      correlationId,
    );

    return result;
  }

  private isStaff(user: AuthenticatedUser): boolean {
    return (
      user.roles.includes(AppRole.ADMIN) ||
      user.roles.includes(AppRole.RECEPTIONIST)
    );
  }

  private async assertMemberAccess(
    memberId: string | undefined,
    actor: AuthenticatedUser,
    correlationId?: string,
  ): Promise<void> {
    if (this.isStaff(actor)) return;
    if (!memberId) {
      throw new ForbiddenException('Members must specify their own memberId');
    }
    const member = await this.memberClient.getMember(memberId, correlationId);
    if (member.keycloakUserId !== actor.sub) {
      throw new ForbiddenException('You may only view your own records');
    }
  }

  async listApplications(
    query: ListQueryDto,
    actor?: AuthenticatedUser,
    correlationId?: string,
  ) {
    if (actor) {
      await this.assertMemberAccess(query.memberId, actor, correlationId);
    }
    const limit = query.limit ?? 25;
    const offset = query.offset ?? 0;
    const where: Prisma.MembershipApplicationWhereInput = {
      ...(query.status ? { status: query.status as ApplicationStatus } : {}),
      ...(query.memberId ? { memberId: query.memberId } : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.membershipApplication.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      this.prisma.membershipApplication.count({ where }),
    ]);
    return { items, total, limit, offset };
  }

  async listMemberships(
    query: ListQueryDto,
    actor: AuthenticatedUser,
    correlationId?: string,
  ) {
    await this.assertMemberAccess(query.memberId, actor, correlationId);
    const limit = query.limit ?? 50;
    const offset = query.offset ?? 0;
    const where: Prisma.MembershipWhereInput = {
      ...(query.status ? { status: query.status as MembershipStatus } : {}),
      ...(query.memberId ? { memberId: query.memberId } : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.membership.findMany({
        where,
        include: {
          periods: { orderBy: { expiryDate: 'desc' }, take: 1 },
        },
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      this.prisma.membership.count({ where }),
    ]);

    return {
      items: rows.map((m) => ({
        id: m.id,
        memberId: m.memberId,
        status: m.status,
        currentPeriodId: m.currentPeriodId,
        currentPeriod: m.periods[0] ?? null,
        expiryDate: m.periods[0]?.expiryDate ?? null,
        planId: m.periods[0]?.planId ?? null,
        selectedActivities: m.periods[0]?.selectedActivities ?? [],
        approvedBy: m.approvedBy,
        approvedAt: m.approvedAt,
        suspendedBy: m.suspendedBy,
        suspendedAt: m.suspendedAt,
        suspensionReason: m.suspensionReason,
        terminatedBy: m.terminatedBy,
        terminatedAt: m.terminatedAt,
        terminationReason: m.terminationReason,
        createdAt: m.createdAt,
      })),
      total,
      limit,
      offset,
    };
  }

  async approveApplication(
    id: string,
    admin: AuthenticatedUser,
    correlationId?: string,
  ) {
    const app = await this.prisma.membershipApplication.findUnique({ where: { id } });
    if (!app) throw new NotFoundException('Application not found');
    if (app.status !== ApplicationStatus.PENDING_APPROVAL) {
      throw new ConflictException(`Application is already ${app.status}`);
    }

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const approvedApp = await tx.membershipApplication.update({
        where: { id },
        data: {
          status: ApplicationStatus.APPROVED,
          approvedBy: admin.sub,
          approvedAt: now,
        },
      });

      const membership = await tx.membership.update({
        where: { memberId: app.memberId },
        data: {
          status: MembershipStatus.AWAITING_PAYMENT,
          approvedBy: admin.sub,
          approvedAt: now,
        },
      });

      return { application: approvedApp, membership };
    });

    await this.notifyMemberBestEffort(
      app.memberId,
      'APPLICATION_APPROVED',
      'SportHub Application Approved',
      'Your membership application has been approved. Please complete your monthly fee payment via Chapa Sandbox to activate access.',
      correlationId,
    );

    return updated;
  }

  async rejectApplication(
    id: string,
    reason: string,
    correlationId?: string,
  ) {
    const app = await this.prisma.membershipApplication.findUnique({ where: { id } });
    if (!app) throw new NotFoundException('Application not found');
    if (app.status !== ApplicationStatus.PENDING_APPROVAL) {
      throw new ConflictException(`Application is already ${app.status}`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const rejectedApp = await tx.membershipApplication.update({
        where: { id },
        data: {
          status: ApplicationStatus.REJECTED,
          rejectionReason: reason.trim(),
        },
      });

      const membership = await tx.membership.update({
        where: { memberId: app.memberId },
        data: { status: MembershipStatus.REJECTED },
      });

      return { application: rejectedApp, membership };
    });

    await this.notifyMemberBestEffort(
      app.memberId,
      'APPLICATION_REJECTED',
      'SportHub Application Rejected',
      `Your membership application was rejected. Reason: ${reason.trim()}`,
      correlationId,
    );

    return updated;
  }

  private async findCurrentPeriod(membership: {
    id: string;
    currentPeriodId: string | null;
  }) {
    if (membership.currentPeriodId) {
      const found = await this.prisma.membershipPeriod.findUnique({
        where: { id: membership.currentPeriodId },
      });
      if (found) return found;
    }
    return this.prisma.membershipPeriod.findFirst({
      where: { membershipId: membership.id },
      orderBy: { expiryDate: 'desc' },
    });
  }

  async getMembership(id: string) {
    const membership = await this.prisma.membership.findUnique({ where: { id } });
    if (!membership) throw new NotFoundException('Membership not found');
    const currentPeriod = await this.findCurrentPeriod(membership);
    return {
      ...membership,
      currentPeriod,
      expiryDate: currentPeriod?.expiryDate ?? null,
    };
  }

  async getMembershipPeriods(id: string) {
    const membership = await this.prisma.membership.findUnique({ where: { id } });
    if (!membership) throw new NotFoundException('Membership not found');
    const items = await this.prisma.membershipPeriod.findMany({
      where: { membershipId: id },
      orderBy: { startDate: 'desc' },
    });
    return { membershipId: id, items };
  }

  async listMembershipsInternal(query: ListQueryDto) {
    const limit = query.limit ?? 100;
    const offset = query.offset ?? 0;
    const where: Prisma.MembershipWhereInput = query.status
      ? { status: query.status as MembershipStatus }
      : {};

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.membership.findMany({
        where,
        include: {
          periods: { orderBy: { expiryDate: 'desc' }, take: 1 },
        },
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      this.prisma.membership.count({ where }),
    ]);

    return {
      items: rows.map((m) => ({
        id: m.id,
        memberId: m.memberId,
        status: m.status,
        currentPeriodId: m.currentPeriodId,
        expiryDate: m.periods[0]?.expiryDate ?? null,
        planId: m.periods[0]?.planId ?? null,
        selectedActivities: m.periods[0]?.selectedActivities ?? [],
        approvedBy: m.approvedBy,
        approvedAt: m.approvedAt,
        suspendedBy: m.suspendedBy,
        suspendedAt: m.suspendedAt,
        terminatedBy: m.terminatedBy,
        terminatedAt: m.terminatedAt,
        createdAt: m.createdAt,
      })),
      total,
      limit,
      offset,
    };
  }

  async getMembershipSummaryInternal(id: string) {
    const membership = await this.prisma.membership.findUnique({ where: { id } });
    if (!membership) throw new NotFoundException('Membership not found');
    const currentPeriod = await this.findCurrentPeriod(membership);
    return {
      id: membership.id,
      memberId: membership.memberId,
      status: membership.status,
      expiryDate: currentPeriod?.expiryDate ?? null,
    };
  }

  async getEntitlementInternal(memberId: string, activityCode: string) {
    const membership = await this.prisma.membership.findUnique({
      where: { memberId },
    });
    if (!membership) throw new NotFoundException('Membership not found for member');

    const currentPeriod = await this.findCurrentPeriod(membership);
    const nowMs = Date.now();

    // Never allow stale ACTIVE access past expiry even if hourly cron hasn't run yet.
    let effectiveStatus: MembershipStatus = membership.status;
    if (
      effectiveStatus === MembershipStatus.ACTIVE &&
      (!currentPeriod || currentPeriod.expiryDate.getTime() <= nowMs)
    ) {
      effectiveStatus = MembershipStatus.EXPIRED;
    }

    const activities = Array.isArray(currentPeriod?.selectedActivities)
      ? (currentPeriod!.selectedActivities as string[]).map((a) => a.toUpperCase())
      : [];
    const requested = activityCode.trim().toUpperCase();

    return {
      status: effectiveStatus,
      activityAllowed:
        effectiveStatus === MembershipStatus.ACTIVE && activities.includes(requested),
      expiryDate: currentPeriod?.expiryDate ?? null,
    };
  }

  /**
   * Idempotent payment application called by C4 payment-adapter (INTERNAL_SERVICE only).
   * - Fetches authoritative purchase details (incl. selectedActivities) from C3 billing-service.
   * - Early renewal (<=7d before expiry): extends expiryDate by +30d.
   * - Late renewal (after expiry): starts new 30d period from payment time.
   * - Suspended renewals NEVER auto-reactivate; member remains SUSPENDED.
   * - Calls C3 billing-service mark-paid; throws 503 if Billing is unavailable so C4 retries!
   */
  async applyPaymentInternal(
    membershipId: string,
    idempotencyKey: string,
    dto: ApplyPaymentDto,
    correlationId?: string,
  ) {
    const trimmedKey = idempotencyKey?.trim();
    if (!trimmedKey) {
      throw new BadRequestException('Idempotency-Key header is required');
    }

    // 1. Idempotency replay check (never creates duplicate periods!)
    const existingKey = await this.prisma.idempotencyKey.findUnique({
      where: { key: trimmedKey },
    });
    if (existingKey) {
      // Re-ensure Billing invoice is marked PAID (safe idempotent call if prior sync returned 503)
      await this.billingClient.markInvoicePaid(
        dto.invoiceId,
        dto.paymentId,
        existingKey.resultPeriodId,
        correlationId,
      );
      return existingKey.responseBody;
    }

    // 2. Fetch authoritative purchase details from C3 billing-service
    const details = await this.billingClient.getPurchaseDetails(
      dto.invoiceId,
      correlationId,
    );
    if (details.membershipId !== membershipId) {
      throw new ConflictException('Invoice does not belong to the target membership');
    }

    const membership = await this.prisma.membership.findUnique({
      where: { id: membershipId },
    });
    if (!membership) throw new NotFoundException('Membership not found');

    const now = new Date();
    let startDate: Date;
    let expiryDate: Date;
    let nextStatus: MembershipStatus;
    let periodType: PeriodType;

    if (details.purpose === 'INITIAL') {
      if (membership.status !== MembershipStatus.AWAITING_PAYMENT) {
        throw new ConflictException(
          `INITIAL payment requires AWAITING_PAYMENT status (got ${membership.status})`,
        );
      }
      periodType = PeriodType.INITIAL;
      startDate = now;
      expiryDate = new Date(now.getTime() + MONTH_MS);
      nextStatus = MembershipStatus.ACTIVE;
    } else {
      // RENEWAL
      if (
        !['ACTIVE', 'EXPIRED', 'SUSPENDED'].includes(membership.status)
      ) {
        throw new ConflictException(
          `RENEWAL not allowed for status ${membership.status}`,
        );
      }
      const currentPeriod = await this.findCurrentPeriod(membership);
      const currentExpiry = currentPeriod?.expiryDate ?? null;

      if (currentExpiry && now.getTime() < currentExpiry.getTime() - SEVEN_DAYS_MS) {
        throw new ConflictException(
          'Renewal is allowed starting 7 days before the expiry date.',
        );
      }

      periodType = PeriodType.RENEWAL;
      if (currentExpiry && currentExpiry.getTime() >= now.getTime()) {
        // Within 7-day window before expiry -> extend expiryDate by +30d!
        startDate = currentExpiry;
        expiryDate = new Date(currentExpiry.getTime() + MONTH_MS);
      } else {
        // After expiry -> start new 30d period from payment date!
        startDate = now;
        expiryDate = new Date(now.getTime() + MONTH_MS);
      }

      // Suspended renewal MUST stay SUSPENDED (never auto-reactivate!)
      nextStatus =
        membership.status === MembershipStatus.SUSPENDED
          ? MembershipStatus.SUSPENDED
          : MembershipStatus.ACTIVE;
    }

    const { period, responseBody } = await this.prisma.$transaction(async (tx) => {
      const createdPeriod = await tx.membershipPeriod.create({
        data: {
          membershipId,
          planId: details.planId,
          periodType,
          selectedActivities: details.selectedActivities,
          startDate,
          expiryDate,
          sourcePaymentId: dto.paymentId,
        },
      });

      await tx.membership.update({
        where: { id: membershipId },
        data: {
          status: nextStatus,
          currentPeriodId: createdPeriod.id,
        },
      });

      const body = {
        periodId: createdPeriod.id,
        status: nextStatus,
        periodType,
        startDate: startDate.toISOString(),
        expiryDate: expiryDate.toISOString(),
      };

      await tx.idempotencyKey.create({
        data: {
          key: trimmedKey,
          membershipId,
          resultPeriodId: createdPeriod.id,
          responseBody: body,
        },
      });

      return { period: createdPeriod, responseBody: body };
    });

    // 3. Mark invoice PAID in Billing (throws 503 if Billing down so C4 retries safely!)
    await this.billingClient.markInvoicePaid(
      dto.invoiceId,
      dto.paymentId,
      period.id,
      correlationId,
    );

    await this.notifyMemberBestEffort(
      membership.memberId,
      periodType === PeriodType.INITIAL ? 'MEMBERSHIP_ACTIVATED' : 'MEMBERSHIP_RENEWED',
      periodType === PeriodType.INITIAL
        ? 'SportHub Membership Activated'
        : 'SportHub Membership Renewed',
      nextStatus === MembershipStatus.SUSPENDED
        ? `Your renewal payment was applied (valid until ${expiryDate.toISOString().slice(0, 10)}), but your membership remains SUSPENDED until an Admin approves reactivation.`
        : `Your SportHub membership is ACTIVE until ${expiryDate.toISOString().slice(0, 10)}.`,
      correlationId,
    );

    return responseBody;
  }

  async suspendMembership(
    id: string,
    reason: string,
    admin: AuthenticatedUser,
    correlationId?: string,
  ) {
    const trimmed = reason.trim();
    if (trimmed.length < 5) {
      throw new BadRequestException('A suspension reason (min 5 characters) is required');
    }

    const membership = await this.prisma.membership.findUnique({ where: { id } });
    if (!membership) throw new NotFoundException('Membership not found');
    if (membership.status !== MembershipStatus.ACTIVE) {
      throw new ConflictException(`Cannot suspend membership in status ${membership.status}`);
    }

    const now = new Date();
    // Expiry date is NOT modified! Clock keeps running during suspension.
    const updated = await this.prisma.membership.update({
      where: { id },
      data: {
        status: MembershipStatus.SUSPENDED,
        suspendedBy: admin.sub,
        suspendedAt: now,
        suspensionReason: trimmed,
      },
    });

    await this.notifyMemberBestEffort(
      membership.memberId,
      'MEMBERSHIP_SUSPENDED',
      'SportHub Membership Suspended',
      `Your membership has been suspended. Reason: ${trimmed}. Note: your expiry clock continues running during suspension.`,
      correlationId,
    );

    return updated;
  }

  async reactivateMembership(id: string, correlationId?: string) {
    const membership = await this.prisma.membership.findUnique({ where: { id } });
    if (!membership) throw new NotFoundException('Membership not found');
    if (membership.status !== MembershipStatus.SUSPENDED) {
      throw new ConflictException(
        `Only SUSPENDED memberships can be reactivated (got ${membership.status})`,
      );
    }

    const currentPeriod = await this.findCurrentPeriod(membership);
    if (!currentPeriod || currentPeriod.expiryDate.getTime() <= Date.now()) {
      await this.prisma.membership.update({
        where: { id },
        data: { status: MembershipStatus.EXPIRED },
      });
      throw new ConflictException(
        'Membership expiry date has passed; renewal payment is required before reactivation.',
      );
    }

    // Restores access WITHOUT moving startDate or expiryDate!
    const updated = await this.prisma.membership.update({
      where: { id },
      data: { status: MembershipStatus.ACTIVE },
    });

    await this.notifyMemberBestEffort(
      membership.memberId,
      'MEMBERSHIP_REACTIVATED',
      'SportHub Membership Reactivated',
      `Your membership access has been restored. Expiry date remains ${currentPeriod.expiryDate.toISOString().slice(0, 10)}.`,
      correlationId,
    );

    return {
      ...updated,
      expiryDate: currentPeriod.expiryDate,
    };
  }

  async terminateMembership(
    id: string,
    reason: string,
    admin: AuthenticatedUser,
    correlationId?: string,
  ) {
    const trimmed = reason.trim();
    if (trimmed.length < 5) {
      throw new BadRequestException('A termination reason (min 5 characters) is required');
    }

    const membership = await this.prisma.membership.findUnique({ where: { id } });
    if (!membership) throw new NotFoundException('Membership not found');
    if (membership.status === MembershipStatus.TERMINATED) {
      throw new ConflictException('Membership is already TERMINATED');
    }

    const now = new Date();
    const updated = await this.prisma.membership.update({
      where: { id },
      data: {
        status: MembershipStatus.TERMINATED,
        terminatedBy: admin.sub,
        terminatedAt: now,
        terminationReason: trimmed,
      },
    });

    await this.notifyMemberBestEffort(
      membership.memberId,
      'MEMBERSHIP_TERMINATED',
      'SportHub Membership Terminated',
      `Your membership has been terminated. Reason: ${trimmed}. ${FORFEITURE_NOTE}`,
      correlationId,
    );

    return { ...updated, forfeitureNote: FORFEITURE_NOTE };
  }

  async submitExitRequest(dto: CreateExitRequestDto, correlationId?: string) {
    const membership = await this.prisma.membership.findUnique({
      where: { id: dto.membershipId },
    });
    if (!membership) throw new NotFoundException('Membership not found');
    if (
      membership.status === MembershipStatus.TERMINATED ||
      membership.status === MembershipStatus.REJECTED
    ) {
      throw new ConflictException(
        `Cannot request exit for membership in status ${membership.status}`,
      );
    }

    const pending = await this.prisma.exitRequest.findFirst({
      where: { membershipId: dto.membershipId, status: ExitRequestStatus.EXIT_PENDING },
    });
    if (pending) {
      throw new ConflictException('An EXIT_PENDING request already exists for this membership');
    }

    // Membership retains its existing status & access while EXIT_PENDING!
    const request = await this.prisma.exitRequest.create({
      data: {
        membershipId: dto.membershipId,
        status: ExitRequestStatus.EXIT_PENDING,
        reason: dto.reason.trim(),
      },
    });

    await this.notifyMemberBestEffort(
      membership.memberId,
      'EXIT_REQUEST_SUBMITTED',
      'SportHub Exit Request Submitted',
      `Your exit request is pending review. Your current access continues unless separately suspended. ${FORFEITURE_NOTE}`,
      correlationId,
    );

    return { ...request, forfeitureNote: FORFEITURE_NOTE };
  }

  async listExitRequests(
    query: ListQueryDto,
    actor?: AuthenticatedUser,
    correlationId?: string,
  ) {
    if (actor && !actor.roles.includes(AppRole.ADMIN)) {
      if (!query.membershipId) {
        throw new ForbiddenException('Members must specify their own membershipId');
      }
      const membership = await this.prisma.membership.findUnique({
        where: { id: query.membershipId },
      });
      if (!membership) throw new NotFoundException('Membership not found');
      await this.assertMemberAccess(membership.memberId, actor, correlationId);
    }

    const limit = query.limit ?? 25;
    const offset = query.offset ?? 0;
    const where: Prisma.ExitRequestWhereInput = {
      ...(query.status ? { status: query.status as ExitRequestStatus } : {}),
      ...(query.membershipId ? { membershipId: query.membershipId } : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.exitRequest.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      this.prisma.exitRequest.count({ where }),
    ]);
    return { items, total, limit, offset };
  }

  async decideExitRequest(
    id: string,
    decision: ExitDecisionDto,
    admin: AuthenticatedUser,
    correlationId?: string,
  ) {
    const exitReq = await this.prisma.exitRequest.findUnique({ where: { id } });
    if (!exitReq) throw new NotFoundException('Exit request not found');
    if (exitReq.status !== ExitRequestStatus.EXIT_PENDING) {
      throw new ConflictException(`Exit request is already ${exitReq.status}`);
    }

    const membership = await this.prisma.membership.findUnique({
      where: { id: exitReq.membershipId },
    });
    if (!membership) throw new NotFoundException('Membership not found');

    const now = new Date();
    if (decision === ExitDecisionDto.APPROVE) {
      const updated = await this.prisma.$transaction(async (tx) => {
        const req = await tx.exitRequest.update({
          where: { id },
          data: {
            status: ExitRequestStatus.EXIT_APPROVED,
            decidedBy: admin.sub,
            decidedAt: now,
          },
        });
        const mem = await tx.membership.update({
          where: { id: membership.id },
          data: {
            status: MembershipStatus.TERMINATED,
            terminatedBy: admin.sub,
            terminatedAt: now,
            terminationReason: exitReq.reason,
          },
        });
        return { exitRequest: req, membership: mem, forfeitureNote: FORFEITURE_NOTE };
      });

      await this.notifyMemberBestEffort(
        membership.memberId,
        'EXIT_APPROVED',
        'SportHub Exit Request Approved',
        `Your exit request was approved and your membership is now TERMINATED. ${FORFEITURE_NOTE}`,
        correlationId,
      );
      return updated;
    }

    // REJECT: leaves existing membership status unchanged!
    const rejected = await this.prisma.exitRequest.update({
      where: { id },
      data: {
        status: ExitRequestStatus.EXIT_REJECTED,
        decidedBy: admin.sub,
        decidedAt: now,
      },
    });

    await this.notifyMemberBestEffort(
      membership.memberId,
      'EXIT_REJECTED',
      'SportHub Exit Request Rejected',
      'Your exit request was rejected. Your existing membership status remains unchanged.',
      correlationId,
    );

    return { exitRequest: rejected, membership };
  }

  // ---- Expiry & T-7 / T-3 / T-0 Reminder Schedulers (owned by Lifecycle!) ----

  @Cron(CronExpression.EVERY_HOUR)
  async expireOverdueMemberships(now = new Date()): Promise<{ expiredCount: number }> {
    const candidates = await this.prisma.membership.findMany({
      where: {
        status: { in: [MembershipStatus.ACTIVE, MembershipStatus.SUSPENDED] },
      },
      include: {
        periods: { orderBy: { expiryDate: 'desc' }, take: 1 },
      },
    });

    let expiredCount = 0;
    for (const m of candidates) {
      const latest = m.periods[0];
      if (!latest || latest.expiryDate.getTime() <= now.getTime()) {
        await this.prisma.membership.update({
          where: { id: m.id },
          data: { status: MembershipStatus.EXPIRED },
        });
        expiredCount++;
      }
    }

    if (expiredCount > 0) {
      this.logger.log(`Expired ${expiredCount} overdue membership(s)`);
    }
    return { expiredCount };
  }

  @Cron(CronExpression.EVERY_DAY_AT_8AM)
  async runRenewalReminders(now = new Date()): Promise<{ sent: number; skippedDuplicates: number }> {
    const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const candidates = await this.prisma.membership.findMany({
      where: {
        status: { in: [MembershipStatus.ACTIVE, MembershipStatus.SUSPENDED] },
      },
      include: {
        periods: { orderBy: { expiryDate: 'desc' }, take: 1 },
      },
    });

    let sent = 0;
    let skippedDuplicates = 0;

    for (const m of candidates) {
      const latest = m.periods[0];
      if (!latest) continue;

      const exp = latest.expiryDate;
      const expUtc = Date.UTC(exp.getUTCFullYear(), exp.getUTCMonth(), exp.getUTCDate());
      const daysLeft = Math.round((expUtc - todayUtc) / DAY_MS);

      if (!(REMINDER_DAYS as readonly number[]).includes(daysLeft)) continue;

      const targetExpiryDate = new Date(expUtc);
      const existing = await this.prisma.reminderDispatchLog.findUnique({
        where: {
          membershipId_daysBefore_targetExpiryDate: {
            membershipId: m.id,
            daysBefore: daysLeft,
            targetExpiryDate,
          },
        },
      });
      if (existing) {
        skippedDuplicates++;
        continue;
      }

      await this.prisma.reminderDispatchLog.create({
        data: {
          membershipId: m.id,
          daysBefore: daysLeft,
          targetExpiryDate,
        },
      });

      const expiryStr = exp.toISOString().slice(0, 10);
      await this.notifyMemberBestEffort(
        m.memberId,
        daysLeft === 0 ? 'EXPIRY_DAY_REMINDER' : `RENEWAL_REMINDER_${daysLeft}D`,
        daysLeft === 0
          ? 'Your SportHub membership expires today'
          : `Your SportHub membership expires in ${daysLeft} days`,
        daysLeft === 0
          ? `Your membership expires today (${expiryStr}). Renew now to continue accessing your sports.`
          : `Reminder: your membership expires on ${expiryStr} (${daysLeft} days remaining). You can renew now.`,
      );
      sent++;
    }

    return { sent, skippedDuplicates };
  }
}
