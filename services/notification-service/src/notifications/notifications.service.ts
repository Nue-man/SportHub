import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DeliveryStatus, NotificationChannel, Prisma } from '@prisma/client';
import { AuthenticatedUser } from '../auth/roles';
import { PrismaService } from '../prisma/prisma.service';
import {
  DeliveryLogQueryDto,
  NotificationChannelDto,
  NotificationQueryDto,
  SendNotificationDto,
} from './dto/notification.dto';
import { SmtpMailerService } from './smtp-mailer.service';

export interface DeliveryChannelResult {
  channel: NotificationChannelDto;
  notificationId: string;
  status: 'SENT' | 'FAILED';
  error?: string;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: SmtpMailerService,
  ) {}

  renderTemplate(
    text: string,
    vars?: Record<string, string | number>,
  ): string {
    if (!vars) return text;
    return text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) =>
      Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : `{{${key}}}`,
    );
  }

  async send(dto: SendNotificationDto): Promise<{
    accepted: true;
    eventType: string;
    results: DeliveryChannelResult[];
  }> {
    const channels =
      dto.channels && dto.channels.length > 0
        ? Array.from(new Set(dto.channels))
        : [NotificationChannelDto.EMAIL, NotificationChannelDto.IN_APP];

    // Optional DB template override when matching code exists
    const template = await this.prisma.notificationTemplate.findUnique({
      where: { code: dto.eventType },
    });
    const subject = this.renderTemplate(
      template ? template.subject : dto.subject,
      dto.templateVars,
    );
    const body = this.renderTemplate(
      template ? template.body : dto.body,
      dto.templateVars,
    );
    const recipientEmail = dto.recipientEmail.trim().toLowerCase();
    const results: DeliveryChannelResult[] = [];

    for (const channel of channels) {
      const prismaChannel =
        channel === NotificationChannelDto.EMAIL
          ? NotificationChannel.EMAIL
          : NotificationChannel.IN_APP;

      const notification = await this.prisma.notification.create({
        data: {
          recipientUserId: dto.recipientUserId,
          recipientEmail,
          channel: prismaChannel,
          eventType: dto.eventType,
          subject,
          body,
        },
      });

      if (channel === NotificationChannelDto.IN_APP) {
        await this.prisma.deliveryAttempt.create({
          data: {
            notificationId: notification.id,
            status: DeliveryStatus.SENT,
            error: null,
          },
        });
        results.push({ channel, notificationId: notification.id, status: 'SENT' });
        continue;
      }

      // EMAIL delivery via SMTP / Mailpit — failure is logged, never throws/crashes!
      try {
        await this.mailer.sendEmail({
          to: recipientEmail,
          subject,
          text: body,
        });
        await this.prisma.deliveryAttempt.create({
          data: {
            notificationId: notification.id,
            status: DeliveryStatus.SENT,
            error: null,
          },
        });
        results.push({ channel, notificationId: notification.id, status: 'SENT' });
      } catch (err) {
        const message = (err as Error).message || 'SMTP send failed';
        this.logger.warn(
          `Email delivery FAILED notificationId=${notification.id} event=${dto.eventType}: ${message}`,
        );
        await this.prisma.deliveryAttempt.create({
          data: {
            notificationId: notification.id,
            status: DeliveryStatus.FAILED,
            error: message,
          },
        });
        results.push({
          channel,
          notificationId: notification.id,
          status: 'FAILED',
          error: message,
        });
      }
    }

    return { accepted: true, eventType: dto.eventType, results };
  }

  async getMyNotifications(user: AuthenticatedUser, query: NotificationQueryDto) {
    const limit = query.limit ?? 25;
    const offset = query.offset ?? 0;

    const where: Prisma.NotificationWhereInput = {
      recipientUserId: user.sub,
      channel: NotificationChannel.IN_APP,
      ...(query.unreadOnly ? { readAt: null } : {}),
    };

    const [items, total, unreadCount] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({
        where: {
          recipientUserId: user.sub,
          channel: NotificationChannel.IN_APP,
          readAt: null,
        },
      }),
    ]);

    return { items, total, unreadCount, limit, offset };
  }

  async markAsRead(id: string, user: AuthenticatedUser) {
    const existing = await this.prisma.notification.findUnique({
      where: { id },
    });
    if (!existing || existing.channel !== NotificationChannel.IN_APP) {
      throw new NotFoundException('Notification not found');
    }
    if (existing.recipientUserId !== user.sub) {
      throw new ForbiddenException('You may only mark your own notifications as read');
    }
    if (existing.readAt !== null) {
      return existing;
    }

    return this.prisma.notification.update({
      where: { id },
      data: { readAt: new Date() },
    });
  }

  async getDeliveryLogs(query: DeliveryLogQueryDto) {
    const limit = query.limit ?? 25;
    const offset = query.offset ?? 0;

    const where: Prisma.DeliveryAttemptWhereInput = {
      ...(query.status
        ? {
            status:
              query.status === 'SENT' ? DeliveryStatus.SENT : DeliveryStatus.FAILED,
          }
        : {}),
      ...(query.eventType
        ? { notification: { eventType: query.eventType } }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.deliveryAttempt.findMany({
        where,
        include: { notification: true },
        orderBy: { attemptedAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      this.prisma.deliveryAttempt.count({ where }),
    ]);

    return {
      items: rows.map((row) => ({
        id: row.id,
        notificationId: row.notificationId,
        status: row.status,
        error: row.error,
        attemptedAt: row.attemptedAt,
        eventType: row.notification.eventType,
        channel: row.notification.channel,
        recipientEmail: row.notification.recipientEmail,
        subject: row.notification.subject,
      })),
      total,
      limit,
      offset,
    };
  }
}
