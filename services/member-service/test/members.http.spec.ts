import { randomBytes, randomUUID } from 'node:crypto';
import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  Injectable,
  ValidationPipe,
} from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { AppRole, PUBLIC_KEY } from '../src/auth/roles';
import { RolesGuard } from '../src/auth/roles.guard';
import { LifecycleClient } from '../src/clients/lifecycle.client';
import { NotificationClient } from '../src/clients/notification.client';
import { ServiceTokenService } from '../src/common/service-token.service';
import { MembersController } from '../src/members/members.controller';
import { MembersService } from '../src/members/members.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { QrCryptoService } from '../src/qr/qr-crypto.service';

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
    const subHeader = String(req.headers['x-test-sub'] ?? 'test-user');
    req.user = {
      sub: subHeader,
      roles: roleHeader ? roleHeader.split(',') : [],
    };
    return true;
  }
}

describe('MembersController HTTP & RBAC contract', () => {
  let app: INestApplication;
  let membersServiceMock: jest.Mocked<MembersService>;
  const sampleId = randomUUID();

  beforeAll(async () => {
    process.env.QR_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    membersServiceMock = {
      registerMember: jest.fn().mockResolvedValue({ id: sampleId }),
      listMembers: jest.fn().mockResolvedValue({ items: [], total: 0, limit: 25, offset: 0 }),
      getMe: jest.fn().mockResolvedValue({ id: sampleId }),
      updateMe: jest.fn().mockResolvedValue({ id: sampleId }),
      getMyActiveQr: jest.fn().mockResolvedValue({
        token: 'opaque-token',
        memberNumber: 'SH-2026-ABCDEF',
        issuedAt: new Date().toISOString(),
      }),
      getById: jest.fn().mockResolvedValue({ id: sampleId }),
      generateQr: jest.fn().mockResolvedValue({ token: 'opaque-token' }),
      regenerateQr: jest.fn().mockResolvedValue({ token: 'opaque-token-2' }),
      revokeQr: jest.fn().mockResolvedValue({ memberId: sampleId, revoked: true }),
      verifyQr: jest.fn().mockResolvedValue({
        outcome: 'NOT_ACTIVE',
        memberId: sampleId,
        activityCode: 'SWIMMING',
      }),
      getMemberInternal: jest.fn().mockResolvedValue({ id: sampleId }),
    } as unknown as jest.Mocked<MembersService>;

    const moduleRef = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 30 }])],
      controllers: [MembersController],
      providers: [
        { provide: MembersService, useValue: membersServiceMock },
        { provide: PrismaService, useValue: {} },
        { provide: QrCryptoService, useValue: {} },
        { provide: ServiceTokenService, useValue: {} },
        { provide: LifecycleClient, useValue: {} },
        { provide: NotificationClient, useValue: {} },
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

  it('GET /members/me/qr resolves before :id and sets Cache-Control: no-store', async () => {
    const res = await request(app.getHttpServer())
      .get('/members/me/qr')
      .set('x-test-role', AppRole.MEMBER)
      .expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.token).toBe('opaque-token');
  });

  it('enforces ADMIN-only & mandatory reason on POST /members/:id/qr/revoke', async () => {
    await request(app.getHttpServer())
      .post(`/members/${sampleId}/qr/revoke`)
      .set('x-test-role', AppRole.RECEPTIONIST)
      .send({ reason: 'Lost card' })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/members/${sampleId}/qr/revoke`)
      .set('x-test-role', AppRole.MEMBER)
      .send({ reason: 'Lost card' })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/members/${sampleId}/qr/revoke`)
      .set('x-test-role', AppRole.ADMIN)
      .send({ reason: 'no' })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/members/${sampleId}/qr/revoke`)
      .set('x-test-role', AppRole.ADMIN)
      .send({ reason: 'Lost phone reported' })
      .expect(200);
  });

  it('restricts POST /members/qr/verify to ADMIN & RECEPTIONIST and validates activityCode', async () => {
    await request(app.getHttpServer())
      .post('/members/qr/verify')
      .set('x-test-role', AppRole.MEMBER)
      .send({ token: 'abc', activityCode: 'SWIMMING' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/members/qr/verify')
      .set('x-test-role', AppRole.RECEPTIONIST)
      .send({ token: 'abc', activityCode: 'INVALID_SPORT' })
      .expect(400);

    const res = await request(app.getHttpServer())
      .post('/members/qr/verify')
      .set('x-test-role', AppRole.RECEPTIONIST)
      .send({ token: 'abc', activityCode: 'SWIMMING' })
      .expect(200);
    expect(res.body.outcome).toBe('NOT_ACTIVE');
  });

  it('enforces INTERNAL_SERVICE on GET /internal/members/:id', async () => {
    await request(app.getHttpServer())
      .get(`/internal/members/${sampleId}`)
      .set('x-test-role', AppRole.ADMIN)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/internal/members/${sampleId}`)
      .set('x-test-role', AppRole.INTERNAL_SERVICE)
      .expect(200);
  });

  it('rejects malformed UUID on GET /members/:id with 400', async () => {
    await request(app.getHttpServer())
      .get('/members/not-a-uuid')
      .set('x-test-role', AppRole.ADMIN)
      .expect(400);
  });
});
