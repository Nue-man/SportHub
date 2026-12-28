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
import { BillingController } from '../src/billing/billing.controller';
import { BillingService } from '../src/billing/billing.service';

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

describe('BillingController HTTP & RBAC contract', () => {
  let app: INestApplication;
  const sampleId = randomUUID();

  beforeAll(async () => {
    const mockService: Partial<BillingService> = {
      listActivities: jest.fn().mockResolvedValue([]),
      listPlans: jest.fn().mockResolvedValue([]),
      updatePlan: jest.fn().mockResolvedValue({ id: sampleId, monthlyPrice: 1500 }),
      createInvoice: jest.fn().mockResolvedValue({ id: sampleId }),
      listInvoices: jest.fn().mockResolvedValue({ items: [], total: 0 }),
      getInvoice: jest.fn().mockResolvedValue({ id: sampleId }),
      validatePlanSelection: jest.fn().mockResolvedValue({ valid: true }),
      getPayableInternal: jest.fn().mockResolvedValue({ invoiceId: sampleId, amount: 1000 }),
      getPurchaseDetailsInternal: jest.fn().mockResolvedValue({ invoiceId: sampleId, selectedActivities: ['GYM'] }),
      markPaidInternal: jest.fn().mockResolvedValue({ id: sampleId, status: 'PAID' }),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [BillingController],
      providers: [
        { provide: BillingService, useValue: mockService },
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

  it('allows public GET /activities and GET /plans', async () => {
    await request(app.getHttpServer()).get('/activities').expect(200);
    await request(app.getHttpServer()).get('/plans').expect(200);
  });

  it('restricts PATCH /plans/:id to ADMIN only', async () => {
    await request(app.getHttpServer())
      .patch(`/plans/${sampleId}`)
      .set('x-test-role', AppRole.RECEPTIONIST)
      .send({ monthlyPrice: 1500 })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/plans/${sampleId}`)
      .set('x-test-role', AppRole.ADMIN)
      .send({ monthlyPrice: 1500 })
      .expect(200);
  });

  it('rejects removed UPGRADE purpose on POST /invoices with 400', async () => {
    await request(app.getHttpServer())
      .post('/invoices')
      .set('x-test-role', AppRole.MEMBER)
      .send({
        memberId: sampleId,
        membershipId: sampleId,
        planId: sampleId,
        purpose: 'UPGRADE',
        selectedActivities: ['FOOTBALL'],
      })
      .expect(400);
  });

  it('enforces INTERNAL_SERVICE on all /internal/* endpoints', async () => {
    await request(app.getHttpServer())
      .get(`/internal/invoices/${sampleId}/purchase-details`)
      .set('x-test-role', AppRole.ADMIN)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/internal/invoices/${sampleId}/purchase-details`)
      .set('x-test-role', AppRole.INTERNAL_SERVICE)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/internal/invoices/${sampleId}/mark-paid`)
      .set('x-test-role', AppRole.RECEPTIONIST)
      .send({ paymentId: sampleId, periodId: sampleId })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/internal/invoices/${sampleId}/mark-paid`)
      .set('x-test-role', AppRole.INTERNAL_SERVICE)
      .send({ paymentId: sampleId, periodId: sampleId })
      .expect(200);
  });
});
