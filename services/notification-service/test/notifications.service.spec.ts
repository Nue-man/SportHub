import { randomUUID } from 'node:crypto';
import { ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import { DeliveryStatus, NotificationChannel } from '@prisma/client';
import { AppRole, AuthenticatedUser } from '../src/auth/roles';
import { NotificationChannelDto } from '../src/notifications/dto/notification.dto';
import { NotificationsService } from '../src/notifications/notifications.service';
import { SmtpMailerService } from '../src/notifications/smtp-mailer.service';
import { PrismaService } from '../src/prisma/prisma.service';

function createInMemoryPrisma() {
  const notifications: Array<Record<string, any>> = [];
  const attempts: Array<Record<string, any>> = [];
  const templates: Array<Record<string, any>> = [
    {
      code: 'RENEWAL_REMINDER_7D',
      subject: 'Reminder: {{memberName}}, 7 days left',
      body: 'Your SportHub plan expires on {{expiryDate}}.',
    },
  ];

  const api: Record<string, any> = {
    notificationTemplate: {
      findUnique: jest.fn(async ({ where }) =>
        templates.find((t) => t.code === where.code) ?? null,
      ),
    },
    notification: {
      create: jest.fn(async ({ data }) => {
        const row = { id: randomUUID(), ...data, readAt: null, createdAt: new Date() };
        notifications.push(row);
        return row;
      }),
      findUnique: jest.fn(async ({ where }) =>
        notifications.find((n) => n.id === where.id) ?? null,
      ),
      findMany: jest.fn(async ({ where }) =>
        notifications.filter((n) => {
          if (where.recipientUserId && n.recipientUserId !== where.recipientUserId) return false;
          if (where.channel && n.channel !== where.channel) return false;
          if (where.readAt === null && n.readAt !== null) return false;
          return true;
        }),
      ),
      count: jest.fn(async ({ where }) =>
        notifications.filter((n) => {
          if (where.recipientUserId && n.recipientUserId !== where.recipientUserId) return false;
          if (where.channel && n.channel !== where.channel) return false;
          if (where.readAt === null && n.readAt !== null) return false;
          return true;
        }).length,
      ),
      update: jest.fn(async ({ where, data }) => {
        const row = notifications.find((n) => n.id === where.id)!;
        Object.assign(row, data);
        return row;
      }),
    },
    deliveryAttempt: {
      create: jest.fn(async ({ data }) => {
        const row = { id: randomUUID(), ...data, attemptedAt: new Date() };
        attempts.push(row);
        return row;
      }),
      findMany: jest.fn(async ({ where }) =>
        attempts
          .filter((a) => !where.status || a.status === where.status)
          .map((a) => ({
            ...a,
            notification: notifications.find((n) => n.id === a.notificationId)!,
          })),
      ),
      count: jest.fn(async ({ where }) =>
        attempts.filter((a) => !where.status || a.status === where.status).length,
      ),
    },
    $transaction: jest.fn(async (arg: any) => Promise.all(arg)),
    _store: { notifications, attempts },
  };
  return api;
}

describe('NotificationsService (C5 pure reusable)', () => {
  const member1: AuthenticatedUser = { sub: 'u-1', roles: [AppRole.MEMBER] };
  const member2: AuthenticatedUser = { sub: 'u-2', roles: [AppRole.MEMBER] };

  let prisma: ReturnType<typeof createInMemoryPrisma>;
  let mailer: jest.Mocked<SmtpMailerService>;
  let service: NotificationsService;
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    prisma = createInMemoryPrisma();
    mailer = { sendEmail: jest.fn().mockResolvedValue(undefined) } as unknown as jest.Mocked<SmtpMailerService>;
    service = new NotificationsService(prisma as unknown as PrismaService, mailer);
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  it('delivers EMAIL and IN_APP notifications and logs SENT for both', async () => {
    const res = await service.send({
      recipientUserId: 'u-1',
      recipientEmail: 'ABebe@sporthub.local',
      eventType: 'MEMBERSHIP_APPROVED',
      subject: 'Approved',
      body: 'Please pay via Chapa.',
    });

    expect(res.accepted).toBe(true);
    expect(res.results).toHaveLength(2);
    expect(res.results.every((r) => r.status === 'SENT')).toBe(true);
    expect(mailer.sendEmail).toHaveBeenCalledWith({
      to: 'abebe@sporthub.local',
      subject: 'Approved',
      text: 'Please pay via Chapa.',
    });
  });

  it('applies DB template and {{var}} placeholders safely', async () => {
    await service.send({
      recipientUserId: 'u-1',
      recipientEmail: 'sara@sporthub.local',
      eventType: 'RENEWAL_REMINDER_7D',
      subject: 'fallback',
      body: 'fallback',
      templateVars: { memberName: 'Sara', expiryDate: '2027-01-31' },
      channels: [NotificationChannelDto.EMAIL],
    });

    expect(mailer.sendEmail).toHaveBeenCalledWith({
      to: 'sara@sporthub.local',
      subject: 'Reminder: Sara, 7 days left',
      text: 'Your SportHub plan expires on 2027-01-31.',
    });
  });

  it('records FAILED on SMTP error without crashing while IN_APP persists as SENT', async () => {
    mailer.sendEmail.mockRejectedValueOnce(new Error('SMTP connection refused'));

    const res = await service.send({
      recipientUserId: 'u-1',
      recipientEmail: 'dawit@sporthub.local',
      eventType: 'PAYMENT_RECEIPT',
      subject: 'Receipt',
      body: 'Paid 2,000 ETB',
    });

    expect(res.accepted).toBe(true);
    const emailRes = res.results.find((r) => r.channel === NotificationChannelDto.EMAIL);
    const inAppRes = res.results.find((r) => r.channel === NotificationChannelDto.IN_APP);
    expect(emailRes?.status).toBe('FAILED');
    expect(emailRes?.error).toContain('SMTP connection refused');
    expect(inAppRes?.status).toBe('SENT');
    expect(prisma._store.attempts.some((a: any) => a.status === DeliveryStatus.FAILED)).toBe(true);
  });

  it('scopes GET /notifications/me to caller and enforces ownership on markAsRead', async () => {
    await service.send({
      recipientUserId: 'u-1',
      recipientEmail: 'a@sporthub.local',
      eventType: 'TEST',
      subject: 'Hello u1',
      body: 'Body',
      channels: [NotificationChannelDto.IN_APP],
    });
    const inAppId = prisma._store.notifications.find(
      (n: any) => n.channel === NotificationChannel.IN_APP,
    )!.id;

    expect((await service.getMyNotifications(member2, {})).items).toHaveLength(0);
    const mine = await service.getMyNotifications(member1, {});
    expect(mine.items).toHaveLength(1);
    expect(mine.unreadCount).toBe(1);

    await expect(service.markAsRead(inAppId, member2)).rejects.toThrow(ForbiddenException);
    await expect(service.markAsRead(randomUUID(), member1)).rejects.toThrow(NotFoundException);

    const read = await service.markAsRead(inAppId, member1);
    expect(read.readAt).toBeTruthy();
    expect((await service.getMyNotifications(member1, { unreadOnly: true })).items).toHaveLength(0);
  });

  it('filters delivery logs by status', async () => {
    mailer.sendEmail.mockRejectedValueOnce(new Error('timeout'));
    await service.send({
      recipientUserId: 'u-1',
      recipientEmail: 'a@sporthub.local',
      eventType: 'TEST',
      subject: 'Subj',
      body: 'Body',
    });

    const failed = await service.getDeliveryLogs({ status: 'FAILED' as any });
    expect(failed.total).toBe(1);
    expect(failed.items[0].status).toBe('FAILED');
  });
});
