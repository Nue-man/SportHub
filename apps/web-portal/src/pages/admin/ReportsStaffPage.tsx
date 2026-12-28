import { useState, type FormEvent } from 'react';
import { BellRing, Download, ExternalLink, RefreshCw } from 'lucide-react';
import { sporthubApi } from '../../api/sporthub';
import { useAuth } from '../../auth/AuthContext';
import { ResponsiveTable } from '../../components/ResponsiveTable';
import { Toast, type BannerMessage } from '../../components/Toast';
import { KEYCLOAK_URL } from '../../config';
import type { ReportResult, ReportType } from '../../types';

const REPORT_TYPES: Array<{ value: ReportType; label: string }> = [
  { value: 'memberships', label: 'Memberships' },
  { value: 'plans', label: 'Plans & Sports' },
  { value: 'payments', label: 'Payments & Revenue' },
  { value: 'renewals', label: 'Renewals' },
  { value: 'registrations', label: 'Registrations' },
];

export function ReportsStaffPage() {
  const { getValidAccessToken } = useAuth();
  const [type, setType] = useState<ReportType>('memberships');
  const [status, setStatus] = useState('');
  const [planCode, setPlanCode] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [report, setReport] = useState<ReportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<BannerMessage | null>(null);

  const filters = () => ({
    status: status || undefined,
    planCode: planCode || undefined,
    from: from || undefined,
    to: to || undefined,
  });

  const handleLoad = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const token = await getValidAccessToken();
      if (!token) return;
      const res = await sporthubApi.getReport(token, type, filters());
      setReport(res);
      if (res.isStale) {
        setBanner({
          kind: 'warning',
          text: 'One or more upstream services were unavailable; showing cached snapshot.',
        });
      }
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async (format: 'pdf' | 'xlsx') => {
    setBusy(true);
    setBanner(null);
    try {
      const token = await getValidAccessToken();
      if (!token) return;
      const { blob, filename } = await sporthubApi.exportReport(
        token,
        type,
        format,
        filters(),
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBanner({ kind: 'success', text: `Downloaded ${filename}` });
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshSnapshots = async () => {
    setBusy(true);
    setBanner(null);
    try {
      const token = await getValidAccessToken();
      if (!token) return;
      await sporthubApi.refreshReports(token);
      setBanner({ kind: 'success', text: 'Report snapshots refreshed from C1–C4.' });
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleTriggerReminders = async () => {
    setBusy(true);
    setBanner(null);
    try {
      const token = await getValidAccessToken();
      if (!token) return;
      const res = await sporthubApi.runReminders(token);
      setBanner({
        kind: 'info',
        text: `Reminder scan complete: ${res.sent} sent, ${res.skippedDuplicates} duplicates skipped.`,
      });
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const rowKeys =
    report && report.items.length > 0 ? Object.keys(report.items[0]).slice(0, 7) : [];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1220]">Reports Export &amp; Staff</h1>
          <p className="mt-1 text-sm text-slate-500">
            Filter and export tabular reports to PDF or Excel (.xlsx). ADMIN only.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRefreshSnapshots()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#0B1220] hover:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Refresh Snapshots</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleTriggerReminders()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-2 text-xs font-medium text-[#1D4ED8] hover:bg-[#DBEAFE] disabled:opacity-50"
          >
            <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Run T-7/T-3/T-0 Reminders</span>
          </button>
        </div>
      </div>

      <Toast banner={banner} onDismiss={() => setBanner(null)} />

      <form
        onSubmit={handleLoad}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white shadow-sm p-6"
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="flex flex-col gap-1">
            <label htmlFor="report-type" className="text-xs font-medium text-slate-600">
              Report type
            </label>
            <select
              id="report-type"
              value={type}
              onChange={(e) => setType(e.target.value as ReportType)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0B1220]"
            >
              {REPORT_TYPES.map((rt) => (
                <option key={rt.value} value={rt.value}>
                  {rt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="report-status" className="text-xs font-medium text-slate-600">
              Status filter
            </label>
            <input
              id="report-status"
              type="text"
              placeholder="ACTIVE, EXPIRED..."
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0B1220]"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="report-plan" className="text-xs font-medium text-slate-600">
              Plan code
            </label>
            <select
              id="report-plan"
              value={planCode}
              onChange={(e) => setPlanCode(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0B1220]"
            >
              <option value="">All Plans</option>
              <option value="BASIC">BASIC</option>
              <option value="STANDARD">STANDARD</option>
              <option value="PREMIUM">PREMIUM</option>
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="report-from" className="text-xs font-medium text-slate-600">
              From date
            </label>
            <input
              id="report-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0B1220]"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="report-to" className="text-xs font-medium text-slate-600">
              To date
            </label>
            <input
              id="report-to"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0B1220]"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
          >
            {busy ? 'Loading...' : 'Load Table'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExport('pdf')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-[#0B1220] hover:bg-slate-100 disabled:opacity-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Export PDF</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExport('xlsx')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-[#0B1220] hover:bg-slate-100 disabled:opacity-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Export Excel (.xlsx)</span>
          </button>
        </div>
      </form>

      {report && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <span>Synced: {new Date(report.syncedAt).toLocaleString()}</span>
            {report.total !== undefined && (
              <span className="rounded-full border border-slate-200 bg-white px-3 py-1">
                Total: <strong>{report.total}</strong>
              </span>
            )}
            {report.totalRevenue !== undefined && (
              <span className="rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-1 text-[#1D4ED8]">
                Revenue: <strong>{report.totalRevenue.toLocaleString()} {report.currency ?? 'ETB'}</strong>
              </span>
            )}
            {report.paidCount !== undefined && (
              <span className="rounded-full border border-slate-200 bg-white px-3 py-1">
                Paid: <strong>{report.paidCount}</strong> · Pending: <strong>{report.pendingCount ?? 0}</strong>
              </span>
            )}
            {report.byStatus &&
              Object.entries(report.byStatus).map(([k, v]) => (
                <span
                  key={k}
                  className="rounded-full border border-slate-200 bg-white px-3 py-1"
                >
                  {k}: <strong>{v}</strong>
                </span>
              ))}
          </div>

          <ResponsiveTable<Record<string, unknown>>
            caption={`${type} report table`}
            rows={report.items.map((r, idx) => ({ ...r, __rowKey: String(idx) }))}
            rowKey={(r) => String(r.__rowKey)}
            emptyMessage="No rows match your filter."
            columns={rowKeys.map((key, idx) => ({
              key,
              header: key,
              isRowHeader: idx === 0,
              render: (r) => {
                const val = r[key];
                return Array.isArray(val) ? val.join(', ') : String(val ?? '—');
              },
            }))}
          />
        </section>
      )}

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white shadow-sm p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-[#0B1220]">Receptionist Staff Accounts</h2>
            <p className="text-xs text-slate-500">
              Staff accounts and realm roles are authoritatively managed in Keycloak (reused IdP).
            </p>
          </div>
          <a
            href={`${KEYCLOAK_URL}/admin`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0B1220] hover:bg-slate-100"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Manage in Keycloak</span>
          </a>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
          <p className="font-semibold text-[#0B1220]">Hana Receptionist (Seeded Demo Account)</p>
          <p className="font-mono text-xs text-slate-500">receptionist@sporthub.local · Role: RECEPTIONIST</p>
        </div>
      </section>
    </div>
  );
}
