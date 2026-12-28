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
import { ReportsController } from '../src/reports/reports.controller';
import { ReportsService } from '../src/reports/reports.service';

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

describe('ReportsController HTTP & RBAC contract', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const mockService: Partial<ReportsService> = {
      getMembershipsReport: jest.fn().mockResolvedValue({ total: 0, items: [] }),
      getPlansReport: jest.fn().mockResolvedValue({ items: [] }),
      getPaymentsReport: jest.fn().mockResolvedValue({ totalRevenue: 0, items: [] }),
      getRenewalsReport: jest.fn().mockResolvedValue({ total: 0, items: [] }),
      getRegistrationsReport: jest.fn().mockResolvedValue({ total: 0, items: [] }),
      refreshSnapshots: jest.fn().mockResolvedValue({ savedSnapshots: [] }),
      exportReport: jest.fn().mockResolvedValue({
        buffer: Buffer.from('%PDF-1.4 mock'),
        contentType: 'application/pdf',
        filename: 'sporthub-payments.pdf',
      }),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [ReportsController],
      providers: [
        { provide: ReportsService, useValue: mockService },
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

  it('blocks RECEPTIONIST and MEMBER from all reports and exports', async () => {
    await request(app.getHttpServer()).get('/reports/payments').set('x-test-role', AppRole.RECEPTIONIST).expect(403);
    await request(app.getHttpServer()).get('/reports/memberships').set('x-test-role', AppRole.MEMBER).expect(403);
    await request(app.getHttpServer()).get('/reports/export?type=payments&format=pdf').set('x-test-role', AppRole.RECEPTIONIST).expect(403);
    await request(app.getHttpServer()).post('/admin/reports/refresh').set('x-test-role', AppRole.MEMBER).expect(403);
  });

  it('allows ADMIN to query reports, validate export params, and download PDF', async () => {
    await request(app.getHttpServer()).get('/reports/payments').set('x-test-role', AppRole.ADMIN).expect(200);
    await request(app.getHttpServer()).get('/reports/export?type=bad&format=pdf').set('x-test-role', AppRole.ADMIN).expect(400);

    const res = await request(app.getHttpServer())
      .get('/reports/export?type=payments&format=pdf')
      .set('x-test-role', AppRole.ADMIN)
      .expect(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.headers['content-disposition']).toContain('sporthub-payments.pdf');
  });
});
