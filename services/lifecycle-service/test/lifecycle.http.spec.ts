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
import { LifecycleController } from '../src/lifecycle/lifecycle.controller';
import { LifecycleService } from '../src/lifecycle/lifecycle.service';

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
      sub: 'u-1',
      roles: roleHeader ? roleHeader.split(',') : [],
    };
    return true;
  }
}

describe('LifecycleController HTTP & RBAC contract', () => {
  let app: INestApplication;
  const id = randomUUID();

  beforeAll(async () => {
    const mockService: Partial<LifecycleService> = {
      approveApplication: jest.fn().mockResolvedValue({ ok: true }),
      rejectApplication: jest.fn().mockResolvedValue({ ok: true }),
      suspendMembership: jest.fn().mockResolvedValue({ ok: true }),
      reactivateMembership: jest.fn().mockResolvedValue({ ok: true }),
      terminateMembership: jest.fn().mockResolvedValue({ ok: true, forfeitureNote: 'forfeited' }),
      decideExitRequest: jest.fn().mockResolvedValue({ ok: true }),
      applyPaymentInternal: jest.fn().mockResolvedValue({ periodId: id, status: 'ACTIVE' }),
      getEntitlementInternal: jest.fn().mockResolvedValue({ status: 'ACTIVE', activityAllowed: true }),
      getMembershipSummaryInternal: jest.fn().mockResolvedValue({ id, status: 'ACTIVE' }),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [LifecycleController],
      providers: [
        { provide: LifecycleService, useValue: mockService },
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

  it('blocks RECEPTIONIST from approve, suspend, reactivate, terminate, and exit decision', async () => {
    await request(app.getHttpServer()).post(`/applications/${id}/approve`).set('x-test-role', AppRole.RECEPTIONIST).expect(403);
    await request(app.getHttpServer()).post(`/memberships/${id}/suspend`).set('x-test-role', AppRole.RECEPTIONIST).send({ reason: 'Valid reason' }).expect(403);
    await request(app.getHttpServer()).post(`/memberships/${id}/reactivate`).set('x-test-role', AppRole.RECEPTIONIST).expect(403);
    await request(app.getHttpServer()).post(`/memberships/${id}/terminate`).set('x-test-role', AppRole.RECEPTIONIST).send({ reason: 'Valid reason' }).expect(403);
    await request(app.getHttpServer()).post(`/exit-requests/${id}/decision`).set('x-test-role', AppRole.RECEPTIONIST).send({ decision: 'APPROVE' }).expect(403);

    await request(app.getHttpServer()).post(`/applications/${id}/approve`).set('x-test-role', AppRole.ADMIN).expect(200);
    await request(app.getHttpServer()).post(`/memberships/${id}/terminate`).set('x-test-role', AppRole.ADMIN).send({ reason: 'Confirmed exit' }).expect(200);
  });

  it('enforces INTERNAL_SERVICE on all /internal/* endpoints', async () => {
    await request(app.getHttpServer())
      .post(`/internal/memberships/${id}/apply-payment`)
      .set('x-test-role', AppRole.ADMIN)
      .set('Idempotency-Key', 'k1')
      .send({ paymentId: id, invoiceId: id })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/internal/memberships/${id}/apply-payment`)
      .set('x-test-role', AppRole.INTERNAL_SERVICE)
      .set('Idempotency-Key', 'k1')
      .send({ paymentId: id, invoiceId: id })
      .expect(200);

    await request(app.getHttpServer())
      .get(`/internal/memberships/${id}/entitlement?activity=GYM`)
      .set('x-test-role', AppRole.MEMBER)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/internal/memberships/${id}/entitlement?activity=GYM`)
      .set('x-test-role', AppRole.INTERNAL_SERVICE)
      .expect(200);
  });
});
