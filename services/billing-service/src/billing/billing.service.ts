import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InvoicePurpose, InvoiceStatus, Prisma } from '@prisma/client';
import { LifecycleClient } from '../clients/lifecycle.client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateInvoiceDto,
  InvoicePurposeDto,
  InvoiceQueryDto,
  MarkInvoicePaidDto,
  UpdatePlanDto,
  ValidatePlanSelectionDto,
} from './dto/billing.dto';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1_000;
const RENEWABLE_STATUSES = new Set(['ACTIVE', 'EXPIRED', 'SUSPENDED']);

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycleClient: LifecycleClient,
  ) {}

  private serializePlan(plan: any) {
    return {
      id: plan.id,
      code: plan.code,
      name: plan.name,
      activityLimit: plan.activityLimit,
      monthlyPrice: Number(plan.monthlyPrice),
      currency: plan.currency,
      active: plan.active,
      durationDays: 30,
      allowedActivities: Array.isArray(plan.planActivities)
        ? plan.planActivities.map((pa: any) => pa.activityCode)
        : [],
      updatedAt: plan.updatedAt,
    };
  }

  private serializeInvoice(inv: any) {
    return {
      id: inv.id,
      memberId: inv.memberId,
      membershipId: inv.membershipId,
      planId: inv.planId,
      planCode: inv.plan?.code ?? undefined,
      purpose: inv.purpose,
      selectedActivities: Array.isArray(inv.selectedActivities)
        ? inv.selectedActivities
        : [],
      amount: Number(inv.amount),
      currency: inv.currency,
      status: inv.status,
      linkedPaymentId: inv.linkedPaymentId,
      linkedPeriodId: inv.linkedPeriodId,
      createdAt: inv.createdAt,
      paidAt: inv.paidAt,
    };
  }

  async listActivities() {
    return this.prisma.activity.findMany({
      where: { active: true },
      orderBy: { code: 'asc' },
    });
  }

  async listPlans() {
    const plans = await this.prisma.membershipPlan.findMany({
      where: { active: true },
      include: { planActivities: true },
      orderBy: { activityLimit: 'asc' },
    });
    return plans.map((p) => this.serializePlan(p));
  }

  async updatePlan(id: string, dto: UpdatePlanDto) {
    const existing = await this.prisma.membershipPlan.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Membership plan not found');

    const updated = await this.prisma.membershipPlan.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.monthlyPrice !== undefined ? { monthlyPrice: dto.monthlyPrice } : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
      },
      include: { planActivities: true },
    });
    return this.serializePlan(updated);
  }

  async validatePlanSelection(dto: ValidatePlanSelectionDto) {
    const plan = await this.prisma.membershipPlan.findUnique({
      where: { id: dto.planId },
      include: { planActivities: true },
    });
    if (!plan || !plan.active) {
      throw new NotFoundException('Membership plan not found or inactive');
    }

    const normalized = Array.from(
      new Set(dto.selectedActivities.map((a) => a.trim().toUpperCase())),
    );
    if (normalized.length === 0) {
      throw new BadRequestException('At least one sport activity must be selected');
    }
    if (normalized.length > plan.activityLimit) {
      throw new BadRequestException(
        `Plan ${plan.code} allows at most ${plan.activityLimit} sport activity(ies); got ${normalized.length}`,
      );
    }

    const allowedSet = new Set(plan.planActivities.map((pa) => pa.activityCode));
    const invalid = normalized.filter((code) => !allowedSet.has(code));
    if (invalid.length > 0) {
      throw new BadRequestException(
        `Activity(ies) not permitted on plan ${plan.code}: ${invalid.join(', ')}`,
      );
    }

    return {
      valid: true,
      planId: plan.id,
      planCode: plan.code,
      activityLimit: plan.activityLimit,
      monthlyPrice: Number(plan.monthlyPrice),
      currency: plan.currency,
      selectedActivities: normalized,
    };
  }

  async createInvoice(dto: CreateInvoiceDto, correlationId?: string) {
    const validation = await this.validatePlanSelection({
      planId: dto.planId,
      selectedActivities: dto.selectedActivities,
    });

    // Check Lifecycle eligibility window before creating RENEWAL or INITIAL invoice
    const summary = await this.lifecycleClient.getMembershipSummary(
      dto.membershipId,
      correlationId,
    );

    if (dto.purpose === InvoicePurposeDto.INITIAL) {
      if (summary.status !== 'AWAITING_PAYMENT') {
        throw new ConflictException(
          `INITIAL invoice requires membership status AWAITING_PAYMENT (got ${summary.status})`,
        );
      }
    } else {
      // RENEWAL: allowed from 7 days before expiry, or any time after expiry.
      if (!RENEWABLE_STATUSES.has(summary.status)) {
        throw new ConflictException(
          `RENEWAL not allowed for membership status ${summary.status}`,
        );
      }
      if (summary.expiryDate) {
        const expiryMs = new Date(summary.expiryDate).getTime();
        const windowOpenMs = expiryMs - SEVEN_DAYS_MS;
        if (Date.now() < windowOpenMs) {
          throw new ConflictException({
            code: 'RENEWAL_WINDOW_NOT_OPEN',
            message: 'Renewal is allowed starting 7 days before the expiry date.',
            expiryDate: summary.expiryDate,
          });
        }
      }
    }

    // Price snapshot frozen on creation (future PATCH /plans/:id never alters old invoices).
    const created = await this.prisma.invoice.create({
      data: {
        memberId: dto.memberId,
        membershipId: dto.membershipId,
        planId: validation.planId,
        purpose:
          dto.purpose === InvoicePurposeDto.INITIAL
            ? InvoicePurpose.INITIAL
            : InvoicePurpose.RENEWAL,
        selectedActivities: validation.selectedActivities,
        amount: validation.monthlyPrice,
        currency: validation.currency,
        status: InvoiceStatus.PENDING,
      },
      include: { plan: true },
    });

    return this.serializeInvoice(created);
  }

  async listInvoices(query: InvoiceQueryDto) {
    const limit = query.limit ?? 25;
    const offset = query.offset ?? 0;

    const where: Prisma.InvoiceWhereInput = {
      ...(query.memberId ? { memberId: query.memberId } : {}),
      ...(query.membershipId ? { membershipId: query.membershipId } : {}),
      ...(query.status ? { status: query.status as InvoiceStatus } : {}),
      ...(query.purpose ? { purpose: query.purpose as InvoicePurpose } : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.invoice.findMany({
        where,
        include: { plan: true },
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      this.prisma.invoice.count({ where }),
    ]);

    return {
      items: rows.map((inv) => this.serializeInvoice(inv)),
      total,
      limit,
      offset,
    };
  }

  async getInvoice(id: string) {
    const inv = await this.prisma.invoice.findUnique({
      where: { id },
      include: { plan: true },
    });
    if (!inv) throw new NotFoundException('Invoice not found');
    return this.serializeInvoice(inv);
  }

  /**
   * Minimal financial payload for C4 payment-adapter (keeps C4 domain-agnostic!).
   */
  async getPayableInternal(id: string) {
    const inv = await this.prisma.invoice.findUnique({ where: { id } });
    if (!inv) throw new NotFoundException('Invoice not found');
    return {
      invoiceId: inv.id,
      memberId: inv.memberId,
      membershipId: inv.membershipId,
      amount: Number(inv.amount),
      currency: inv.currency,
      status: inv.status,
    };
  }

  /**
   * Authoritative purchase details incl. selectedActivities for C2 lifecycle-service.
   */
  async getPurchaseDetailsInternal(id: string) {
    const inv = await this.prisma.invoice.findUnique({
      where: { id },
      include: { plan: true },
    });
    if (!inv) throw new NotFoundException('Invoice not found');
    return {
      invoiceId: inv.id,
      memberId: inv.memberId,
      membershipId: inv.membershipId,
      planId: inv.planId,
      planCode: inv.plan.code,
      purpose: inv.purpose,
      selectedActivities: Array.isArray(inv.selectedActivities)
        ? inv.selectedActivities
        : [],
      amount: Number(inv.amount),
      currency: inv.currency,
      status: inv.status,
      linkedPaymentId: inv.linkedPaymentId,
      linkedPeriodId: inv.linkedPeriodId,
    };
  }

  /**
   * Idempotent invoice payment confirmation called by C2 lifecycle-service.
   */
  async markPaidInternal(id: string, dto: MarkInvoicePaidDto) {
    const inv = await this.prisma.invoice.findUnique({
      where: { id },
      include: { plan: true },
    });
    if (!inv) throw new NotFoundException('Invoice not found');

    if (inv.status === InvoiceStatus.PAID) {
      if (
        inv.linkedPaymentId === dto.paymentId &&
        inv.linkedPeriodId === dto.periodId
      ) {
        return this.serializeInvoice(inv);
      }
      throw new ConflictException(
        'Invoice is already PAID by a different payment or period',
      );
    }

    if (inv.status === InvoiceStatus.CANCELLED) {
      throw new ConflictException('Cannot mark a CANCELLED invoice as PAID');
    }

    const updated = await this.prisma.invoice.update({
      where: { id },
      data: {
        status: InvoiceStatus.PAID,
        linkedPaymentId: dto.paymentId,
        linkedPeriodId: dto.periodId,
        paidAt: new Date(),
      },
      include: { plan: true },
    });

    return this.serializeInvoice(updated);
  }
}
