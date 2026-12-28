import { useCallback, useEffect, useState } from 'react';
import { sporthubApi } from '../../api/sporthub';
import { useAuth } from '../../auth/AuthContext';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ResponsiveTable } from '../../components/ResponsiveTable';
import { StatusBadge } from '../../components/StatusBadge';
import { Toast, type BannerMessage } from '../../components/Toast';
import {
  SPORT_LABELS,
  type Member,
  type MembershipApplication,
  type MembershipPlan,
} from '../../types';

export function ApplicationsQueuePage() {
  const { getValidAccessToken } = useAuth();
  const [apps, setApps] = useState<MembershipApplication[]>([]);
  const [members, setMembers] = useState<Record<string, Member>>({});
  const [plans, setPlans] = useState<Record<string, MembershipPlan>>({});
  const [statusFilter, setStatusFilter] = useState<string>('PENDING_APPROVAL');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<MembershipApplication | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [banner, setBanner] = useState<BannerMessage | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getValidAccessToken();
      if (!token) return;
      const [appRes, memRes, planList] = await Promise.all([
        sporthubApi.listApplications(token, { status: statusFilter || undefined, limit: 50 }),
        sporthubApi.listMembers(token, { limit: 100 }),
        sporthubApi.getPlans(),
      ]);
      setApps(appRes.items);
      const mMap: Record<string, Member> = {};
      memRes.items.forEach((m) => (mMap[m.id] = m));
      setMembers(mMap);
      const pMap: Record<string, MembershipPlan> = {};
      planList.forEach((p) => (pMap[p.id] = p));
      setPlans(pMap);
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setLoading(false);
    }
  }, [getValidAccessToken, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleApprove = async (id: string) => {
    setBusyId(id);
    setBanner(null);
    try {
      const token = await getValidAccessToken();
      if (!token) return;
      await sporthubApi.approveApplication(token, id);
      setBanner({ kind: 'success', text: 'Application approved. Member can now pay (AWAITING_PAYMENT).' });
      await load();
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectConfirm = async () => {
    if (!rejectTarget) return;
    if (rejectReason.trim().length < 5) {
      setBanner({ kind: 'error', text: 'Rejection reason must be at least 5 characters.' });
      return;
    }
    setBusyId(rejectTarget.id);
    setBanner(null);
    try {
      const token = await getValidAccessToken();
      if (!token) return;
      await sporthubApi.rejectApplication(token, rejectTarget.id, rejectReason.trim());
      setRejectTarget(null);
      setRejectReason('');
      setBanner({ kind: 'info', text: 'Application rejected.' });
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
          <h1 className="text-2xl font-bold text-[#0B1220]">Applications Queue</h1>
          <p className="mt-1 text-sm text-slate-500">
            Approve or reject monthly applications. Records minimal approval metadata (who &amp; when).
          </p>
        </div>

        <select
          aria-label="Filter applications by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0B1220]"
        >
          <option value="PENDING_APPROVAL">Pending Approval</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
          <option value="">All Statuses</option>
        </select>
      </div>

      <Toast banner={banner} onDismiss={() => setBanner(null)} />

      {loading ? (
        <p className="text-sm text-slate-500">Loading applications...</p>
      ) : (
        <ResponsiveTable
          caption="Membership applications queue"
          rows={apps}
          rowKey={(a) => a.id}
          emptyMessage="No applications match this filter."
          columns={[
            {
              key: 'member',
              header: 'Member',
              isRowHeader: true,
              render: (a) => {
                const m = members[a.memberId];
                return m ? (
                  <div>
                    <p>{m.profile?.fullName ?? m.email}</p>
                    <p className="font-mono text-xs text-slate-500">{m.memberNumber}</p>
                  </div>
                ) : (
                  <span className="font-mono text-xs">{a.memberId.slice(0, 8)}…</span>
                );
              },
            },
            {
              key: 'plan',
              header: 'Monthly Plan',
              render: (a) => plans[a.planId]?.name ?? a.planId.slice(0, 8),
            },
            {
              key: 'sports',
              header: 'Selected Sports',
              render: (a) => a.selectedActivities.map((s) => SPORT_LABELS[s] ?? s).join(', '),
            },
            {
              key: 'status',
              header: 'Status',
              render: (a) => <StatusBadge status={a.status} />,
            },
            {
              key: 'audit',
              header: 'Approved By / At',
              render: (a) =>
                a.approvedAt ? (
                  <div className="text-xs text-slate-600">
                    <p className="font-mono">{a.approvedBy?.slice(0, 10) ?? 'admin'}</p>
                    <p className="text-slate-500">{new Date(a.approvedAt).toLocaleString()}</p>
                  </div>
                ) : (
                  <span className="text-xs text-slate-500">—</span>
                ),
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (a) =>
                a.status === 'PENDING_APPROVAL' ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyId === a.id}
                      onClick={() => void handleApprove(a.id)}
                      className="rounded-lg bg-[#1D4ED8] px-3 py-1 text-xs font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === a.id}
                      onClick={() => {
                        setRejectTarget(a);
                        setRejectReason('');
                      }}
                      className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-slate-500">{a.rejectionReason ?? 'Decided'}</span>
                ),
            },
          ]}
        />
      )}

      <ConfirmDialog
        open={Boolean(rejectTarget)}
        title="Reject Application?"
        description="Provide a clear reason (at least 5 characters) for rejecting this membership application."
        confirmLabel="Reject Application"
        variant="danger"
        busy={Boolean(rejectTarget && busyId === rejectTarget.id)}
        onConfirm={() => void handleRejectConfirm()}
        onClose={() => setRejectTarget(null)}
      >
        <label htmlFor="reject-reason" className="block text-sm font-medium text-slate-800">
          Rejection reason
        </label>
        <textarea
          id="reject-reason"
          rows={3}
          minLength={5}
          required
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0B1220]"
        />
      </ConfirmDialog>
    </div>
  );
}
