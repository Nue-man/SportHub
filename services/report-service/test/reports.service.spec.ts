import { randomUUID } from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';
import { AppRole, AuthenticatedUser } from '../src/auth/roles';
import { UpstreamClient } from '../src/clients/upstream.client';
import { PrismaService } from '../src/prisma/prisma.service';
import { ExportFormatDto, ReportType } from '../src/reports/dto/report.dto';
import { ExportService } from '../src/reports/export.service';
import { ReportsService } from '../src/reports/reports.service';

function createInMemoryPrisma() {
  const snapshots: Array<Record<string, any>> = [];
  const exportJobs: Array<Record<string, any>> = [];

  return {
    reportSnapshot: {
      create: jest.fn(async ({ data }) => {
        const row = { id: randomUUID(), syncedAt: new Date(), ...data };
        snapshots.push(row);
        return row;
      }),
      findFirst: jest.fn(async ({ where }) => {
        const matches = snapshots.filter((s) => s.reportType === where.reportType);
        return matches[matches.length - 1] ?? null;
      }),
    },
    exportJob: {
      create: jest.fn(async ({ data }) => {
        const row = { id: randomUUID(), createdAt: new Date(), ...data };
        exportJobs.push(row);
        return row;
      }),
    },
    _store: { snapshots, exportJobs },
  };
}

describe('ReportsService (filters, stale fallback & exports)', () => {
  const admin: AuthenticatedUser = { sub: 'admin-1', roles: [AppRole.ADMIN] };
  let prisma: ReturnType<typeof createInMemoryPrisma>;
  let upstream: jest.Mocked<UpstreamClient>;
  let service: ReportsService;

  beforeEach(() => {
    prisma = createInMemoryPrisma();
    upstream = {
      fetchMembers: jest.fn().mockResolvedValue([]),
      fetchMemberships: jest.fn().mockResolvedValue([
        { id: '1', memberId: 'm1', status: 'ACTIVE', planId: 'p-std', selectedActivities: ['FOOTBALL', 'GYM'], createdAt: '2026-12-01T00:00:00Z' },
        { id: '2', memberId: 'm2', status: 'SUSPENDED', planId: 'p-bas', selectedActivities: ['SWIMMING'], createdAt: '2026-12-10T00:00:00Z' },
      ]),
      fetchPlans: jest.fn().mockResolvedValue([
        { id: 'p-bas', code: 'BASIC', name: 'Basic', activityLimit: 1, monthlyPrice: 1000, currency: 'ETB' },
        { id: 'p-std', code: 'STANDARD', name: 'Standard', activityLimit: 3, monthlyPrice: 2000, currency: 'ETB' },
      ]),
      fetchInvoices: jest.fn().mockResolvedValue([
        { id: 'i1', purpose: 'INITIAL', status: 'PAID', planCode: 'BASIC', amount: 1000, createdAt: '2026-12-01T00:00:00Z' },
        { id: 'i2', purpose: 'RENEWAL', status: 'PAID', planCode: 'STANDARD', amount: 2000, createdAt: '2026-12-15T00:00:00Z' },
      ]),
      fetchPayments: jest.fn().mockResolvedValue([
        { id: 'pay1', txRef: 'SH-1', status: 'SUCCESS', amount: 2000, currency: 'ETB', createdAt: '2026-12-05T00:00:00Z' },
        { id: 'pay2', txRef: 'SH-2', status: 'FAILED', amount: 1000, currency: 'ETB', createdAt: '2026-12-06T00:00:00Z' },
      ]),
      fetchAllBestEffort: jest.fn().mockResolvedValue({
        data: { memberships: [], payments: [] },
        status: { members: false, memberships: true, plans: false, invoices: false, payments: true },
      }),
    } as unknown as jest.Mocked<UpstreamClient>;

    service = new ReportsService(
      prisma as unknown as PrismaService,
      upstream,
      new ExportService(),
    );
  });

  it('filters memberships & plans, sums SUCCESS revenue only, and isolates RENEWAL invoices', async () => {
    const mem = await service.getMembershipsReport({ status: 'ACTIVE', planCode: 'STANDARD' });
    expect(mem.total).toBe(1);
    expect(mem.byStatus.ACTIVE).toBe(1);
    expect(mem.isStale).toBe(false);

    const plans = await service.getPlansReport({});
    expect(plans.byActivity.FOOTBALL).toBe(1);
    expect(plans.byActivity.SWIMMING).toBe(1);

    const pay = await service.getPaymentsReport({});
    expect(pay.totalRevenue).toBe(2000); // excludes FAILED!

    const ren = await service.getRenewalsReport({});
    expect(ren.total).toBe(1);
    expect(ren.paidCount).toBe(1);
  });

  it('serves cached snapshot flagged isStale=true if upstream goes down', async () => {
    await service.getPaymentsReport({});
    upstream.fetchPayments.mockRejectedValueOnce(new Error('network down'));

    const fallback = await service.getPaymentsReport({});
    expect(fallback.isStale).toBe(true);
    expect(fallback.totalRevenue).toBe(2000);

    // No snapshot at all for members -> throws 503
    upstream.fetchMembers.mockRejectedValueOnce(new Error('network down'));
    await expect(service.getRegistrationsReport({})).rejects.toThrow(ServiceUnavailableException);
  });

  it('exports PDF and XLSX and logs an ExportJob record', async () => {
    const pdf = await service.exportReport(
      { type: ReportType.PAYMENTS, format: ExportFormatDto.PDF },
      admin,
    );
    expect(pdf.contentType).toBe('application/pdf');
    expect(pdf.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const xlsx = await service.exportReport(
      { type: ReportType.MEMBERSHIPS, format: ExportFormatDto.XLSX },
      admin,
    );
    expect(xlsx.filename).toBe('sporthub-memberships.xlsx');
    expect(prisma._store.exportJobs).toHaveLength(2);
  });
});
