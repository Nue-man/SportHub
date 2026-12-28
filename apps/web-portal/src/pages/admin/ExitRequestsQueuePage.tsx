import { useCallback, useEffect, useState } from 'react';
import { sporthubApi } from '../../api/sporthub';
import { useAuth } from '../../auth/AuthContext';
import { ResponsiveTable } from '../../components/ResponsiveTable';
import { StatusBadge } from '../../components/StatusBadge';
import { Toast, type BannerMessage } from '../../components/Toast';
import { FORFEITURE_NOTICE, type ExitRequest } from '../../types';

export function ExitRequestsQueuePage() {
  const { getValidAccessToken } = useAuth();
  const [requests, setRequests] = useState<ExitRequest[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('EXIT_PENDING');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<BannerMessage | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getValidAccessToken();
      if (!token) return;
      const res = await sporthubApi.listExitRequests(token, {
        status: statusFilter || undefined,
        limit: 50,
      });
      setRequests(res.items);
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setLoading(false);
    }
  }, [getValidAccessToken, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (id: string, decision: 'APPROVE' | 'REJECT') => {
    setBusyId(id);
    setBanner(null);
    try {
      const token = await getValidAccessToken();
      if (!token) return;
      await sporthubApi.decideExitRequest(token, id, decision);
      setBanner({
        kind: decision === 'APPROVE' ? 'warning' : 'info',
        text:
          decision === 'APPROVE'
            ? `Exit approved and membership TERMINATED. ${FORFEITURE_NOTICE}`
            : 'Exit request rejected. Previous membership status is preserved.',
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
          <h1 className="text-2xl font-bold text-[#0B1220]">Exit Requests Queue</h1>
          <p className="mt-1 text-sm text-slate-500">
            Approving terminates the membership ({FORFEITURE_NOTICE})
          </p>
        </div>
        <select
          aria-label="Filter exit requests by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0B1220]"
        >
          <option value="EXIT_PENDING">Pending Exit</option>
          <option value="EXIT_APPROVED">Approved</option>
          <option value="EXIT_REJECTED">Rejected</option>
          <option value="">All</option>
        </select>
      </div>

      <Toast banner={banner} onDismiss={() => setBanner(null)} />

      {loading ? (
        <p className="text-sm text-slate-500">Loading exit requests...</p>
      ) : (
        <ResponsiveTable
          caption="Exit requests queue"
          rows={requests}
          rowKey={(r) => r.id}
          emptyMessage="No exit requests match this filter."
          columns={[
            {
              key: 'membershipId',
              header: 'Membership ID',
              isRowHeader: true,
              render: (r) => <span className="font-mono text-xs">{r.membershipId.slice(0, 8)}…</span>,
            },
            {
              key: 'reason',
              header: 'Reason',
              render: (r) => <span className="max-w-xs break-words">{r.reason}</span>,
            },
            {
              key: 'status',
              header: 'Request Status',
              render: (r) => <StatusBadge status={r.status} />,
            },
            {
              key: 'createdAt',
              header: 'Submitted',
              render: (r) => new Date(r.createdAt).toLocaleString(),
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (r) =>
                r.status === 'EXIT_PENDING' ? (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => void decide(r.id, 'APPROVE')}
                      className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      Approve Exit
                    </button>
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => void decide(r.id, 'REJECT')}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-slate-500">
                    Decided {r.decidedAt ? new Date(r.decidedAt).toLocaleDateString() : ''}
                  </span>
                ),
            },
          ]}
        />
      )}
    </div>
  );
}
