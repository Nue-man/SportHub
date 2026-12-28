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
import { PaymentsController } from '../src/payments/payments.controller';
import { PaymentsService } from '../src/payments/payments.service';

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
    req.user = { sub: 'u-1', roles: roleHeader ? roleHeader.split(',') : [] };
    return true;
  }
}

describe('PaymentsController HTTP & RBAC contract', () => {
  let app: INestApplication;
  const id = randomUUID();

  beforeAll(async () => {
    const mockService: Partial<PaymentsService> = {
      listActivations: jest.fn().mockResolvedValue({ items: [], total: 0 }),
      retryActivation: jest.fn().mockResolvedValue({ id, activationStatus: 'DELIVERED' }),
      listHistory: jest.fn().mockResolvedValue({ items: [], total: 0 }),
      handleChapaWebhook: jest.fn().mockResolvedValue({ received: true, duplicate: false }),
      getPayment: jest.fn().mockResolvedValue({ id, status: 'PENDING' }),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [PaymentsController],
      providers: [
        { provide: PaymentsService, useValue: mockService },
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

  it('restricts /admin/activations and /retry to ADMIN only', async () => {
    await request(app.getHttpServer()).get('/admin/activations').set('x-test-role', AppRole.RECEPTIONIST).expect(403);
    await request(app.getHttpServer()).post(`/admin/activations/${id}/retry`).set('x-test-role', AppRole.MEMBER).expect(403);
    await request(app.getHttpServer()).get('/admin/activations').set('x-test-role', AppRole.ADMIN).expect(200);
    await request(app.getHttpServer()).post(`/admin/activations/${id}/retry`).set('x-test-role', AppRole.ADMIN).expect(200);
  });

  it('enforces INTERNAL_SERVICE on GET /internal/payments', async () => {
    await request(app.getHttpServer()).get('/internal/payments').set('x-test-role', AppRole.ADMIN).expect(403);
    await request(app.getHttpServer()).get('/internal/payments').set('x-test-role', AppRole.INTERNAL_SERVICE).expect(200);
  });

  it('allows public webhook endpoint (signature checked in service)', async () => {
    await request(app.getHttpServer())
      .post('/payments/webhooks/chapa')
      .send({ tx_ref: 'SH-PAY-1' })
      .expect(200);
  });
});
