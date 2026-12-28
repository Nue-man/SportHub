import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  ActivationStatus,
  CallbackSource,
  PaymentStatus,
  Prisma,
} from '@prisma/client';
import { BillingClient } from '../clients/billing.client';
import { ChapaClient } from '../clients/chapa.client';
import { LifecycleClient } from '../clients/lifecycle.client';
import { NotificationClient } from '../clients/notification.client';
import { PrismaService } from '../prisma/prisma.service';
import {
  ActivationQueryDto,
  InitializePaymentDto,
  PaymentHistoryQueryDto,
} from './dto/payment.dto';

export const FIXED_RETRY_DELAY_MS = 30_000;
export const DEFAULT_MAX_ATTEMPTS = 5;

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly chapaClient: ChapaClient,
    private readonly billingClient: BillingClient,
    private readonly lifecycleClient: LifecycleClient,
    private readonly notificationClient: NotificationClient,
  ) {}

  private serializePayment(p: any) {
    return {
      id: p.id,
      txRef: p.txRef,
      memberId: p.memberId,
      membershipId: p.membershipId,
      invoiceId: p.invoiceId,
      amount: Number(p.amount),
      currency: p.currency,
      status: p.status,
      chapaRef: p.chapaRef,
      checkoutUrl: p.checkoutUrl,
      verifiedAt: p.verifiedAt,
      createdAt: p.createdAt,
      activationDelivery: p.activationDelivery
        ? {
            id: p.activationDelivery.id,
            activationStatus: p.activationDelivery.activationStatus,
            attemptCount: p.activationDelivery.attemptCount,
            maxAttempts: p.activationDelivery.maxAttempts,
            nextRetryAt: p.activationDelivery.nextRetryAt,
            lastAttemptAt: p.activationDelivery.lastAttemptAt,
            lastError: p.activationDelivery.lastError,
          }
        : null,
    };
  }

  private hashPayload(raw: string): string {
    return createHash('sha256').update(raw, 'utf8').digest('hex');
  }

  async initializePayment(
    dto: InitializePaymentDto,
    idempotencyKey: string,
    correlationId?: string,
  ) {
    const trimmedKey = idempotencyKey?.trim();
    if (!trimmedKey) {
      throw new BadRequestException('Idempotency-Key header is required');
    }

    // Idempotent replay
    const existing = await this.prisma.payment.findUnique({
      where: { idempotencyKey: trimmedKey },
      include: { activationDelivery: true },
    });
    if (existing) {
      return this.serializePayment(existing);
    }

    // Authoritative payable amount from Billing (domain-agnostic: no plan/activity!)
    const payable = await this.billingClient.getPayableInvoice(
      dto.invoiceId,
      correlationId,
    );
    if (payable.status !== 'PENDING') {
      throw new ConflictException(`Invoice is not payable (status=${payable.status})`);
    }

    const txRef = `SH-PAY-${Date.now()}-${randomBytes(4).toString('hex').toUpperCase()}`;
    const checkout = await this.chapaClient.initializeTransaction({
      amount: payable.amount,
      currency: payable.currency,
      email: dto.email,
      firstName: dto.firstName,
      lastName: dto.lastName,
      txRef,
      callbackUrl:
        process.env.CHAPA_CALLBACK_URL ??
        'http://localhost:8080/api/v1/payments/webhooks/chapa',
      returnUrl:
        process.env.CHAPA_RETURN_URL ?? 'http://localhost:3000/payments/return',
    });

    const created = await this.prisma.payment.create({
      data: {
        txRef,
        memberId: payable.memberId,
        membershipId: payable.membershipId,
        invoiceId: payable.invoiceId,
        amount: payable.amount,
        currency: payable.currency,
        status: PaymentStatus.PENDING,
        checkoutUrl: checkout.checkoutUrl,
        idempotencyKey: trimmedKey,
      },
      include: { activationDelivery: true },
    });

    return this.serializePayment(created);
  }

  async getPayment(id: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id },
      include: { activationDelivery: true },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    return this.serializePayment(payment);
  }

  async getPaymentByTxRef(txRef: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { txRef },
      include: { activationDelivery: true },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    return this.serializePayment(payment);
  }

  async listHistory(query: PaymentHistoryQueryDto) {
    const limit = query.limit ?? 25;
    const offset = query.offset ?? 0;
    const where: Prisma.PaymentWhereInput = query.memberId
      ? { memberId: query.memberId }
      : {};

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.payment.findMany({
        where,
        include: { activationDelivery: true },
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      this.prisma.payment.count({ where }),
    ]);

    return {
      items: rows.map((p) => this.serializePayment(p)),
      total,
      limit,
      offset,
    };
  }

  async verifyPayment(id: string, correlationId?: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id },
      include: { activationDelivery: true },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    return this.verifyAndProcess(payment, CallbackSource.RETURN_VERIFY, undefined, true, correlationId);
  }

  async handleChapaWebhook(
    rawBody: string,
    signatureHeader: string | undefined,
    payload: { tx_ref?: string; trx_ref?: string },
    correlationId?: string,
  ) {
    if (!this.chapaClient.verifyWebhookSignature(rawBody, signatureHeader)) {
      throw new UnauthorizedException('Invalid Chapa webhook signature');
    }

    const txRef = payload.tx_ref ?? payload.trx_ref;
    if (!txRef) {
      throw new BadRequestException('Webhook payload missing tx_ref');
    }

    const payment = await this.prisma.payment.findUnique({
      where: { txRef },
      include: { activationDelivery: true },
    });
    if (!payment) throw new NotFoundException('Payment not found for tx_ref');

    const payloadHash = this.hashPayload(rawBody);
    const duplicate = await this.prisma.paymentCallback.findUnique({
      where: { payloadHash },
    });
    if (duplicate) {
      return { received: true, duplicate: true, paymentId: payment.id };
    }

    const processed = await this.verifyAndProcess(
      payment,
      CallbackSource.WEBHOOK,
      payloadHash,
      true,
      correlationId,
    );
    return { received: true, duplicate: false, payment: processed };
  }

  private async verifyAndProcess(
    payment: any,
    source: CallbackSource,
    payloadHash: string | undefined,
    signatureValid: boolean,
    correlationId?: string,
  ) {
    // Already verified SUCCESS — never revert or duplicate activation_deliveries!
    if (payment.status === PaymentStatus.SUCCESS) {
      if (payloadHash) {
        await this.prisma.paymentCallback.create({
          data: { paymentId: payment.id, source, payloadHash, signatureValid },
        });
      }
      return this.serializePayment(payment);
    }

    // Independent backend verification against Chapa Sandbox (never trust redirect!)
    const verified = await this.chapaClient.verifyTransaction(payment.txRef);
    const callbackHash =
      payloadHash ??
      this.hashPayload(`${source}:${payment.txRef}:${verified.status}:${verified.chapaRef ?? ''}`);

    if (verified.status === 'failed') {
      const updated = await this.prisma.$transaction(async (tx) => {
        const existingCb = await tx.paymentCallback.findUnique({
          where: { payloadHash: callbackHash },
        });
        if (!existingCb) {
          await tx.paymentCallback.create({
            data: { paymentId: payment.id, source, payloadHash: callbackHash, signatureValid },
          });
        }
        return tx.payment.update({
          where: { id: payment.id },
          data: { status: PaymentStatus.FAILED, chapaRef: verified.chapaRef },
          include: { activationDelivery: true },
        });
      });
      return this.serializePayment(updated);
    }

    if (verified.status !== 'success') {
      return this.serializePayment(payment);
    }

    // Validate amount & currency match authoritative invoice amount!
    if (
      verified.amount === null ||
      verified.amount + 0.001 < Number(payment.amount) ||
      (verified.currency && verified.currency.toUpperCase() !== payment.currency.toUpperCase())
    ) {
      this.logger.error(
        `Chapa amount/currency mismatch txRef=${payment.txRef} expected=${payment.amount} ${payment.currency} got=${verified.amount} ${verified.currency}`,
      );
      throw new ConflictException('Verified Chapa amount or currency mismatch');
    }

    const now = new Date();
    // Atomic commit: Payment SUCCESS + durable activation_delivery(PENDING, nextRetryAt=NOW())
    // Payment is NEVER reverted to FAILED even if Lifecycle is unavailable!
    const { delivery } = await this.prisma.$transaction(async (tx) => {
      const existingCb = await tx.paymentCallback.findUnique({
        where: { payloadHash: callbackHash },
      });
      if (!existingCb) {
        await tx.paymentCallback.create({
          data: { paymentId: payment.id, source, payloadHash: callbackHash, signatureValid },
        });
      }

      const updatedPay = await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.SUCCESS,
          chapaRef: verified.chapaRef,
          verifiedAt: now,
        },
      });

      const createdDelivery = await tx.activationDelivery.create({
        data: {
          paymentId: updatedPay.id,
          membershipId: updatedPay.membershipId,
          invoiceId: updatedPay.invoiceId,
          idempotencyKey: `activate:${updatedPay.id}`,
          activationStatus: ActivationStatus.PENDING,
          attemptCount: 0,
          maxAttempts: DEFAULT_MAX_ATTEMPTS,
          nextRetryAt: now, // Initialized to NOW() for immediate pickup!
        },
      });

      return { payment: updatedPay, delivery: createdDelivery };
    });

    // Synchronous first attempt (domain-agnostic: paymentId + invoiceId only!)
    await this.attemptDelivery(delivery.id, correlationId);

    return this.getPayment(payment.id);
  }

  async attemptDelivery(deliveryId: string, correlationId?: string) {
    const delivery = await this.prisma.activationDelivery.findUnique({
      where: { id: deliveryId },
    });
    if (!delivery) throw new NotFoundException('Activation delivery not found');
    if (delivery.activationStatus === ActivationStatus.DELIVERED) {
      return delivery;
    }

    const now = new Date();
    const outcome = await this.lifecycleClient.applyPayment(
      delivery.membershipId,
      {
        paymentId: delivery.paymentId,
        invoiceId: delivery.invoiceId,
      },
      delivery.idempotencyKey,
      correlationId,
    );

    if (outcome.ok) {
      return this.prisma.activationDelivery.update({
        where: { id: delivery.id },
        data: {
          activationStatus: ActivationStatus.DELIVERED,
          attemptCount: delivery.attemptCount + 1,
          lastAttemptAt: now,
          lastError: null,
        },
      });
    }

    const nextAttempts = delivery.attemptCount + 1;
    const exhausted = !outcome.retryable || nextAttempts >= delivery.maxAttempts;

    const updated = await this.prisma.activationDelivery.update({
      where: { id: delivery.id },
      data: {
        activationStatus: exhausted
          ? ActivationStatus.FAILED_NEEDS_RETRY
          : ActivationStatus.RETRYING,
        attemptCount: nextAttempts,
        lastAttemptAt: now,
        nextRetryAt: new Date(now.getTime() + FIXED_RETRY_DELAY_MS),
        lastError: outcome.error ?? 'Unknown activation failure',
      },
    });

    if (exhausted) {
      this.logger.error(
        `Activation delivery ${delivery.id} moved to FAILED_NEEDS_RETRY after ${nextAttempts} attempt(s): ${updated.lastError}`,
      );
      await this.notificationClient.sendBestEffort(
        {
          recipientUserId: process.env.ADMIN_ALERT_USER_ID ?? 'admin',
          recipientEmail: process.env.ADMIN_ALERT_EMAIL ?? 'admin@sporthub.local',
          eventType: 'ACTIVATION_FAILED_NEEDS_RETRY',
          subject: 'SportHub Action Needed: Failed Membership Activation',
          body: `Payment ${delivery.paymentId} succeeded, but activation delivery ${delivery.id} requires retry (${updated.lastError}).`,
          channels: ['EMAIL', 'IN_APP'],
        },
        correlationId,
      );
    }

    return updated;
  }

  /**
   * Persistent background retry worker (polls every 15s, fixed 30s delay, max 5 attempts).
   */
  @Cron('*/15 * * * * *')
  async processPendingActivations(now = new Date()): Promise<{ processed: number }> {
    const due = await this.prisma.activationDelivery.findMany({
      where: {
        activationStatus: { in: [ActivationStatus.PENDING, ActivationStatus.RETRYING] },
        nextRetryAt: { lte: now },
      },
      orderBy: { nextRetryAt: 'asc' },
      take: 20,
    });

    for (const row of due) {
      await this.attemptDelivery(row.id);
    }
    return { processed: due.length };
  }

  async listActivations(query: ActivationQueryDto) {
    const limit = query.limit ?? 50;
    const offset = query.offset ?? 0;
    const where: Prisma.ActivationDeliveryWhereInput = query.status
      ? { activationStatus: query.status as ActivationStatus }
      : {};

    const [items, total] = await this.prisma.$transaction([
      this.prisma.activationDelivery.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      this.prisma.activationDelivery.count({ where }),
    ]);
    return { items, total, limit, offset };
  }

  /**
   * One-click Admin recovery: resets attempt_count=0, next_retry_at=NOW(), and runs immediately.
   */
  async retryActivation(id: string, correlationId?: string) {
    const delivery = await this.prisma.activationDelivery.findUnique({ where: { id } });
    if (!delivery) throw new NotFoundException('Activation delivery not found');
    if (delivery.activationStatus === ActivationStatus.DELIVERED) {
      throw new ConflictException('Activation delivery is already DELIVERED');
    }

    await this.prisma.activationDelivery.update({
      where: { id },
      data: {
        activationStatus: ActivationStatus.PENDING,
        attemptCount: 0,
        nextRetryAt: new Date(),
      },
    });

    return this.attemptDelivery(id, correlationId);
  }
}
