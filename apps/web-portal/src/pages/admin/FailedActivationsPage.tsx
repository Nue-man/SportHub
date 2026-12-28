import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { sporthubApi } from '../../api/sporthub';
import { useAuth } from '../../auth/AuthContext';
import { ResponsiveTable } from '../../components/ResponsiveTable';
import { StatusBadge } from '../../components/StatusBadge';
import { Toast, type BannerMessage } from '../../components/Toast';
import type { ActivationDelivery, ActivationStatus } from '../../types';

export function FailedActivationsPage() {
  const { getValidAccessToken } = useAuth();
  const [rows, setRows] = useState<ActivationDelivery[]>([]);
  const [statusFilter, setStatusFilter] = useState<ActivationStatus | ''>('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<BannerMessage | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getValidAccessToken();
      if (!token) return;
      const res = await sporthubApi.listActivations(token, {
        status: statusFilter || undefined,
        limit: 100,
      });
      setRows(res.items);
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setLoading(false);
    }
  }, [getValidAccessToken, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRetry = async (id: string) => {
    setBusyId(id);
    setBanner(null);
    try {
      const token = await getValidAccessToken();
      if (!token) return;
      const updated = await sporthubApi.retryActivation(token, id);
      setBanner({
        kind: updated.activationStatus === 'DELIVERED' ? 'success' : 'warning',
        text: `Retry triggered -> activation status is now ${updated.activationStatus}.`,
      });
      await load();
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1220]">Activation Delivery Queue</h1>
          <p className="mt-1 text-sm text-slate-500">
            Fixed 30-second retry delay (max 5 attempts). Use the single retry action once Lifecycle is back online.
          </p>
        </div>

        <div className="flex gap-2">
          <select
            aria-label="Filter activations by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as ActivationStatus | '')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0B1220]"
          >
            <option value="">All Deliveries</option>
            <option value="FAILED_NEEDS_RETRY">Failed (Needs Retry)</option>
            <option value="RETRYING">Retrying</option>
            <option value="PENDING">Pending</option>
            <option value="DELIVERED">Delivered</option>
          </select>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0B1220] hover:bg-slate-100"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <Toast banner={banner} onDismiss={() => setBanner(null)} />

      {loading ? (
        <p className="text-sm text-slate-500">Loading activation deliveries...</p>
      ) : (
        <ResponsiveTable
          caption="Activation delivery records"
          rows={rows}
          rowKey={(r) => r.id}
          emptyMessage="No activation delivery records found."
          columns={[
            {
              key: 'paymentId',
              header: 'Payment ID',
              isRowHeader: true,
              render: (r) => <span className="font-mono text-xs">{r.paymentId.slice(0, 8)}…</span>,
            },
            {
              key: 'membershipId',
              header: 'Membership ID',
              render: (r) => <span className="font-mono text-xs">{r.membershipId.slice(0, 8)}…</span>,
            },
            {
              key: 'status',
              header: 'Status',
              render: (r) => <StatusBadge status={r.activationStatus} />,
            },
            {
              key: 'attempts',
              header: 'Attempts',
              render: (r) => `${r.attemptCount} / ${r.maxAttempts}`,
            },
            {
              key: 'lastError',
              header: 'Last Error',
              render: (r) => (
                <span className="max-w-xs break-words text-xs text-slate-600">
                  {r.lastError ?? '—'}
                </span>
              ),
            },
            {
              key: 'action',
              header: 'Action',
              render: (r) =>
                r.activationStatus !== 'DELIVERED' ? (
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => void handleRetry(r.id)}
                    className="rounded-lg bg-[#1D4ED8] px-3 py-1 text-xs font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
                  >
                    {busyId === r.id ? 'Retrying...' : 'Retry activation'}
                  </button>
                ) : (
                  <span className="text-xs text-[#1D4ED8]">Done</span>
                ),
            },
          ]}
        />
      )}
    </div>
  );
}
