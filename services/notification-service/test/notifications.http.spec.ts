import { randomUUID } from 'node:crypto';
import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  Injectable,
  ValidationPipe,
} from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppRole, PUBLIC_KEY } from '../src/auth/roles';
import { RolesGuard } from '../src/auth/roles.guard';
import { NotificationsController } from '../src/notifications/notifications.controller';
import { NotificationsService } from '../src/notifications/notifications.service';

@Injectable()
class TestAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(ctx: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (isPublic) return true;
    const req = ctx.switchToHttp().getRequest();
    const roleHeader = String(req.headers['x-test-role'] ?? '');
    req.user = {
      sub: String(req.headers['x-test-sub'] ?? 'u-1'),
      roles: roleHeader ? roleHeader.split(',') : [],
    };
    return true;
  }
}

describe('NotificationsController HTTP & RBAC contract', () => {
  let app: INestApplication;
  const sampleId = randomUUID();

  beforeAll(async () => {
    const mockService: Partial<NotificationsService> = {
      getMyNotifications: jest.fn().mockResolvedValue({ items: [], total: 0, unreadCount: 0 }),
      getDeliveryLogs: jest.fn().mockResolvedValue({ items: [], total: 0 }),
      markAsRead: jest.fn().mockResolvedValue({ id: sampleId, readAt: new Date().toISOString() }),
      send: jest.fn().mockResolvedValue({ accepted: true, eventType: 'TEST', results: [] }),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [NotificationsController],
      providers: [
        { provide: NotificationsService, useValue: mockService },
        { provide: APP_GUARD, useClass: TestAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('enforces INTERNAL_SERVICE on POST /internal/notifications/send and returns 202', async () => {
    const payload = {
      recipientUserId: 'u-1',
      recipientEmail: 'abebe@sporthub.local',
      eventType: 'MEMBERSHIP_APPROVED',
      subject: 'Approved',
      body: 'Please pay your fee.',
    };

    await request(app.getHttpServer())
      .post('/internal/notifications/send')
      .set('x-test-role', AppRole.ADMIN)
      .send(payload)
      .expect(403);

    await request(app.getHttpServer())
      .post('/internal/notifications/send')
      .set('x-test-role', AppRole.MEMBER)
      .send(payload)
      .expect(403);

    await request(app.getHttpServer())
      .post('/internal/notifications/send')
      .set('x-test-role', AppRole.INTERNAL_SERVICE)
      .send({ ...payload, recipientEmail: 'not-an-email' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/internal/notifications/send')
      .set('x-test-role', AppRole.INTERNAL_SERVICE)
      .send(payload)
      .expect(202);
  });

  it('restricts GET /notifications/logs to ADMIN only', async () => {
    await request(app.getHttpServer())
      .get('/notifications/logs')
      .set('x-test-role', AppRole.MEMBER)
      .expect(403);

    await request(app.getHttpServer())
      .get('/notifications/logs')
      .set('x-test-role', AppRole.RECEPTIONIST)
      .expect(403);

    await request(app.getHttpServer())
      .get('/notifications/logs')
      .set('x-test-role', AppRole.ADMIN)
      .expect(200);
  });

  it('allows MEMBER to list own inbox and rejects malformed UUID on read', async () => {
    await request(app.getHttpServer())
      .get('/notifications/me')
      .set('x-test-role', AppRole.MEMBER)
      .expect(200);

    await request(app.getHttpServer())
      .patch('/notifications/bad-uuid/read')
      .set('x-test-role', AppRole.MEMBER)
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/notifications/${sampleId}/read`)
      .set('x-test-role', AppRole.MEMBER)
      .expect(200);
  });
});
