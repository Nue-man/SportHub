import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ExportFormat } from '@prisma/client';
import { AuthenticatedUser } from '../auth/roles';
import { UpstreamClient } from '../clients/upstream.client';
import { PrismaService } from '../prisma/prisma.service';
import { ExportFormatDto, ExportQueryDto, ReportFilterDto, ReportType } from './dto/report.dto';
import { ExportService, TableColumn } from './export.service';

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly upstream: UpstreamClient,
    private readonly exporter: ExportService,
  ) {}

  private inDateRange(dateVal: any, filter: ReportFilterDto): boolean {
    if (!filter.from && !filter.to) return true;
    if (!dateVal) return false;
    const ms = new Date(dateVal).getTime();
    if (Number.isNaN(ms)) return false;
    if (filter.from && ms < new Date(filter.from).getTime()) return false;
    if (filter.to && ms > new Date(filter.to).getTime() + 86_399_999) return false;
    return true;
  }

  private async saveSnapshot(reportType: string, dataJson: any) {
    return this.prisma.reportSnapshot.create({
      data: { reportType, dataJson, isStale: false },
    });
  }

  private async getLatestSnapshot(reportType: string) {
    return this.prisma.reportSnapshot.findFirst({
      where: { reportType },
      orderBy: { syncedAt: 'desc' },
    });
  }

  private async resolveRows(
    reportType: string,
    fetcher: () => Promise<Array<Record<string, any>>>,
    correlationId?: string,
  ): Promise<{ rows: Array<Record<string, any>>; isStale: boolean; syncedAt: Date }> {
    try {
      const rows = await fetcher();
      const saved = await this.saveSnapshot(reportType, rows);
      return { rows, isStale: false, syncedAt: saved.syncedAt };
    } catch {
      const cached = await this.getLatestSnapshot(reportType);
      if (cached && Array.isArray(cached.dataJson)) {
        return {
          rows: cached.dataJson as Array<Record<string, any>>,
          isStale: true,
          syncedAt: cached.syncedAt,
        };
      }
      throw new ServiceUnavailableException(
        `Upstream source for '${reportType}' is unavailable and no cached snapshot exists`,
      );
    }
    void correlationId;
  }

  async refreshSnapshots(correlationId?: string) {
    const { data, status } = await this.upstream.fetchAllBestEffort(correlationId);
    const saved: string[] = [];

    for (const [key, rows] of Object.entries(data)) {
      if (Array.isArray(rows)) {
        await this.saveSnapshot(key, rows);
        saved.push(key);
      }
    }

    return {
      syncedAt: new Date().toISOString(),
      status,
      savedSnapshots: saved,
    };
  }

  async getMembershipsReport(filter: ReportFilterDto, correlationId?: string) {
    const [{ rows, isStale, syncedAt }, plansSnap] = await Promise.all([
      this.resolveRows('memberships', () => this.upstream.fetchMemberships(correlationId)),
      this.upstream.fetchPlans(correlationId).catch(() => []),
    ]);

    const planCodeById = new Map<string, string>();
    for (const p of plansSnap) {
      if (p.id && p.code) planCodeById.set(String(p.id), String(p.code));
    }

    const filtered = rows
      .map((r) => ({
        id: r.id,
        memberId: r.memberId,
        status: r.status,
        planCode: r.planCode ?? planCodeById.get(String(r.planId ?? '')) ?? null,
        selectedActivities: r.selectedActivities ?? [],
        expiryDate: r.expiryDate ?? null,
        approvedBy: r.approvedBy ?? null,
        suspendedBy: r.suspendedBy ?? null,
        terminatedBy: r.terminatedBy ?? null,
        createdAt: r.createdAt ?? null,
      }))
      .filter((r) => {
        if (filter.status && r.status !== filter.status.toUpperCase()) return false;
        if (filter.planCode && r.planCode !== filter.planCode.toUpperCase()) return false;
        return this.inDateRange(r.createdAt, filter);
      });

    const byStatus: Record<string, number> = {};
    for (const r of filtered) {
      byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    }

    return { reportType: ReportType.MEMBERSHIPS, isStale, syncedAt, total: filtered.length, byStatus, items: filtered };
  }

  async getPlansReport(filter: ReportFilterDto, correlationId?: string) {
    const [plansRes, membershipsRes] = await Promise.all([
      this.resolveRows('plans', () => this.upstream.fetchPlans(correlationId)),
      this.resolveRows('memberships', () => this.upstream.fetchMemberships(correlationId)),
    ]);

    const planById = new Map<string, Record<string, any>>();
    for (const p of plansRes.rows) planById.set(String(p.id), p);

    const byPlan: Record<string, number> = {};
    const byActivity: Record<string, number> = {};

    for (const m of membershipsRes.rows) {
      if (filter.status && m.status !== filter.status.toUpperCase()) continue;
      if (!this.inDateRange(m.createdAt, filter)) continue;
      const plan = planById.get(String(m.planId ?? ''));
      const code = String(m.planCode ?? plan?.code ?? 'UNKNOWN');
      byPlan[code] = (byPlan[code] ?? 0) + 1;
      for (const act of Array.isArray(m.selectedActivities) ? m.selectedActivities : []) {
        byActivity[String(act)] = (byActivity[String(act)] ?? 0) + 1;
      }
    }

    const items = plansRes.rows.map((p) => ({
      code: p.code,
      name: p.name,
      activityLimit: p.activityLimit,
      monthlyPrice: p.monthlyPrice,
      currency: p.currency ?? 'ETB',
      memberCount: byPlan[String(p.code)] ?? 0,
    }));

    return {
      reportType: ReportType.PLANS,
      isStale: plansRes.isStale || membershipsRes.isStale,
      syncedAt: membershipsRes.syncedAt,
      items,
      byActivity,
    };
  }

  async getPaymentsReport(filter: ReportFilterDto, correlationId?: string) {
    const { rows, isStale, syncedAt } = await this.resolveRows(
      'payments',
      () => this.upstream.fetchPayments(correlationId),
    );

    const filtered = rows.filter((p) => {
      if (filter.status && p.status !== filter.status.toUpperCase()) return false;
      return this.inDateRange(p.createdAt, filter);
    });

    const totalRevenue = filtered
      .filter((p) => p.status === 'SUCCESS')
      .reduce((sum, p) => sum + Number(p.amount ?? 0), 0);

    return {
      reportType: ReportType.PAYMENTS,
      isStale,
      syncedAt,
      total: filtered.length,
      totalRevenue,
      currency: 'ETB',
      items: filtered,
    };
  }

  async getRenewalsReport(filter: ReportFilterDto, correlationId?: string) {
    const { rows, isStale, syncedAt } = await this.resolveRows(
      'invoices',
      () => this.upstream.fetchInvoices(correlationId),
    );

    const filtered = rows.filter((inv) => {
      if (inv.purpose !== 'RENEWAL') return false;
      if (filter.status && inv.status !== filter.status.toUpperCase()) return false;
      if (filter.planCode && inv.planCode !== filter.planCode.toUpperCase()) return false;
      return this.inDateRange(inv.createdAt, filter);
    });

    const paidCount = filtered.filter((r) => r.status === 'PAID').length;
    return {
      reportType: ReportType.RENEWALS,
      isStale,
      syncedAt,
      total: filtered.length,
      paidCount,
      pendingCount: filtered.length - paidCount,
      items: filtered,
    };
  }

  async getRegistrationsReport(filter: ReportFilterDto, correlationId?: string) {
    const { rows, isStale, syncedAt } = await this.resolveRows(
      'members',
      () => this.upstream.fetchMembers(correlationId),
    );

    const filtered = rows
      .map((m) => ({
        id: m.id,
        memberNumber: m.memberNumber,
        email: m.email,
        fullName: m.fullName ?? m.profile?.fullName ?? '',
        createdAt: m.createdAt ?? null,
      }))
      .filter((m) => this.inDateRange(m.createdAt, filter));

    return {
      reportType: ReportType.REGISTRATIONS,
      isStale,
      syncedAt,
      total: filtered.length,
      items: filtered,
    };
  }

  async exportReport(
    dto: ExportQueryDto,
    actor: AuthenticatedUser,
    correlationId?: string,
  ): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
    const filter: ReportFilterDto = {
      status: dto.status,
      planCode: dto.planCode,
      from: dto.from,
      to: dto.to,
    };

    let title: string;
    let columns: TableColumn[];
    let rows: Array<Record<string, any>>;

    switch (dto.type) {
      case ReportType.MEMBERSHIPS: {
        const rep = await this.getMembershipsReport(filter, correlationId);
        title = 'Memberships Report';
        columns = [
          { header: 'Member ID', key: 'memberId', width: 34 },
          { header: 'Status', key: 'status', width: 18 },
          { header: 'Plan', key: 'planCode', width: 14 },
          { header: 'Activities', key: 'selectedActivities', width: 28 },
          { header: 'Expiry Date', key: 'expiryDate', width: 22 },
          { header: 'Approved By', key: 'approvedBy', width: 18 },
        ];
        rows = rep.items;
        break;
      }
      case ReportType.PLANS: {
        const rep = await this.getPlansReport(filter, correlationId);
        title = 'Monthly Plans Report';
        columns = [
          { header: 'Code', key: 'code', width: 14 },
          { header: 'Name', key: 'name', width: 18 },
          { header: 'Activity Limit', key: 'activityLimit', width: 16 },
          { header: 'Monthly Price (ETB)', key: 'monthlyPrice', width: 20 },
          { header: 'Members', key: 'memberCount', width: 14 },
        ];
        rows = rep.items;
        break;
      }
      case ReportType.PAYMENTS: {
        const rep = await this.getPaymentsReport(filter, correlationId);
        title = `Payments & Revenue Report (Total: ${rep.totalRevenue} ETB)`;
        columns = [
          { header: 'Tx Ref', key: 'txRef', width: 28 },
          { header: 'Status', key: 'status', width: 14 },
          { header: 'Amount', key: 'amount', width: 14 },
          { header: 'Currency', key: 'currency', width: 10 },
          { header: 'Created At', key: 'createdAt', width: 24 },
        ];
        rows = rep.items;
        break;
      }
      case ReportType.RENEWALS: {
        const rep = await this.getRenewalsReport(filter, correlationId);
        title = 'Renewals Report';
        columns = [
          { header: 'Invoice ID', key: 'id', width: 34 },
          { header: 'Plan', key: 'planCode', width: 14 },
          { header: 'Amount', key: 'amount', width: 14 },
          { header: 'Status', key: 'status', width: 14 },
          { header: 'Created At', key: 'createdAt', width: 24 },
        ];
        rows = rep.items;
        break;
      }
      case ReportType.REGISTRATIONS: {
        const rep = await this.getRegistrationsReport(filter, correlationId);
        title = 'Registrations Report';
        columns = [
          { header: 'Member #', key: 'memberNumber', width: 18 },
          { header: 'Full Name', key: 'fullName', width: 26 },
          { header: 'Email', key: 'email', width: 30 },
          { header: 'Registered At', key: 'createdAt', width: 24 },
        ];
        rows = rep.items;
        break;
      }
    }

    await this.prisma.exportJob.create({
      data: {
        requestedBy: actor.sub,
        reportType: dto.type,
        format: dto.format === ExportFormatDto.PDF ? ExportFormat.PDF : ExportFormat.XLSX,
        filtersJson: filter as any,
      },
    });

    if (dto.format === ExportFormatDto.PDF) {
      const buffer = await this.exporter.generatePdfBuffer(title, columns, rows);
      return {
        buffer,
        contentType: 'application/pdf',
        filename: `sporthub-${dto.type}.pdf`,
      };
    }

    const buffer = await this.exporter.generateXlsxBuffer(dto.type, columns, rows);
    return {
      buffer,
      contentType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: `sporthub-${dto.type}.xlsx`,
    };
  }
}
