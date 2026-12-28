import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { sporthubApi } from '../../api/sporthub';
import { useAuth } from '../../auth/AuthContext';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ResponsiveTable } from '../../components/ResponsiveTable';
import { StatusBadge } from '../../components/StatusBadge';
import { Toast, type BannerMessage } from '../../components/Toast';
import { FORFEITURE_NOTICE, type Member, type Membership } from '../../types';

type ActionKind = 'suspend' | 'terminate' | 'revoke_qr';

interface ModalState {
  kind: ActionKind;
  member: Member;
  membership: Membership | null;
}

export function AdminMembersPage() {
  const { getValidAccessToken } = useAuth();
  const [members, setMembers] = useState<Member[]>([]);
  const [memberships, setMemberships] = useState<Record<string, Membership>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<ModalState | null>(null);
  const [reason, setReason] = useState('');
  const [banner, setBanner] = useState<BannerMessage | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getValidAccessToken();
      if (!token) return;
      const [memRes, msRes] = await Promise.all([
        sporthubApi.listMembers(token, { limit: 100 }),
        sporthubApi.listMemberships(token, { limit: 100 }),
      ]);
      setMembers(memRes.items);
      const map: Record<string, Membership> = {};
      msRes.items.forEach((ms) => (map[ms.memberId] = ms));
      setMemberships(map);
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setLoading(false);
    }
  }, [getValidAccessToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleReactivate = async (ms: Membership) => {
    setBusy(true);
    setBanner(null);
    try {
      const token = await getValidAccessToken();
      if (!token) return;
      await sporthubApi.reactivateMembership(token, ms.id);
      setBanner({ kind: 'success', text: 'Membership reactivated without moving expiry dates.' });
      await load();
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleModalConfirm = async () => {
    if (!modal) return;
    if (reason.trim().length < 5) {
      setBanner({ kind: 'error', text: 'A reason (at least 5 characters) is required.' });
      return;
    }
    setBusy(true);
    setBanner(null);
    try {
      const token = await getValidAccessToken();
      if (!token) return;

      if (modal.kind === 'suspend' && modal.membership) {
        await sporthubApi.suspendMembership(token, modal.membership.id, reason.trim());
        setBanner({ kind: 'warning', text: 'Membership suspended. Expiry clock continues running.' });
      } else if (modal.kind === 'terminate' && modal.membership) {
        await sporthubApi.terminateMembership(token, modal.membership.id, reason.trim());
        setBanner({ kind: 'warning', text: `Membership terminated. ${FORFEITURE_NOTICE}` });
      } else if (modal.kind === 'revoke_qr') {
        await sporthubApi.revokeQr(token, modal.member.id, reason.trim());
        setBanner({ kind: 'warning', text: 'QR card revoked. It can no longer be displayed or scanned.' });
      }

      setModal(null);
      setReason('');
      await load();
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const openModal = (kind: ActionKind, member: Member, membership: Membership | null) => {
    setReason('');
    setModal({ kind, member, membership });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1220]">Members Management</h1>
        <p className="mt-1 text-sm text-slate-500">
          Suspend, reactivate (without moving dates), terminate, or revoke QR cards. Minimal inline who/when metadata only.
        </p>
      </div>

      <Toast banner={banner} onDismiss={() => setBanner(null)} />

      {loading ? (
        <p className="text-sm text-slate-500">Loading members...</p>
      ) : (
        <ResponsiveTable
          caption="Admin members management"
          rows={members}
          rowKey={(m) => m.id}
          emptyMessage="No members registered yet."
          columns={[
            {
              key: 'member',
              header: 'Member',
              isRowHeader: true,
              render: (m) => (
                <div>
                  <p>{m.profile?.fullName ?? m.email}</p>
                  <p className="font-mono text-xs text-slate-500">{m.memberNumber}</p>
                </div>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (m) => {
                const ms = memberships[m.id];
                return ms ? <StatusBadge status={ms.status} /> : <span className="text-xs text-slate-500">NO APP</span>;
              },
            },
            {
              key: 'expiry',
              header: 'Expiry',
              render: (m) => {
                const exp = memberships[m.id]?.expiryDate;
                return exp ? new Date(exp).toLocaleDateString() : '—';
              },
            },
            {
              key: 'audit',
              header: 'Who / When',
              render: (m) => {
                const ms = memberships[m.id];
                if (!ms) return <span className="text-xs text-slate-500">—</span>;
                if (ms.terminatedAt) {
                  return (
                    <span className="text-xs text-rose-800">
                      Terminated {new Date(ms.terminatedAt).toLocaleDateString()} ({ms.terminatedBy?.slice(0, 8)})
                    </span>
                  );
                }
                if (ms.suspendedAt && ms.status === 'SUSPENDED') {
                  return (
                    <span className="text-xs text-amber-800">
                      Suspended {new Date(ms.suspendedAt).toLocaleDateString()} ({ms.suspendedBy?.slice(0, 8)})
                    </span>
                  );
                }
                if (ms.approvedAt) {
                  return (
                    <span className="text-xs text-slate-600">
                      Approved {new Date(ms.approvedAt).toLocaleDateString()} ({ms.approvedBy?.slice(0, 8)})
                    </span>
                  );
                }
                return <span className="text-xs text-slate-500">—</span>;
              },
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (m) => {
                const ms = memberships[m.id] ?? null;
                return (
                  <div className="flex flex-wrap gap-1.5">
                    {ms?.status === 'ACTIVE' && (
                      <button
                        type="button"
                        onClick={() => openModal('suspend', m, ms)}
                        className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
                      >
                        Suspend
                      </button>
                    )}
                    {ms?.status === 'SUSPENDED' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReactivate(ms)}
                        className="rounded-lg bg-[#1D4ED8] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
                      >
                        Reactivate
                      </button>
                    )}
                    {ms && ms.status !== 'TERMINATED' && (
                      <button
                        type="button"
                        onClick={() => openModal('terminate', m, ms)}
                        className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700"
                      >
                        Terminate
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openModal('revoke_qr', m, ms)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100"
                    >
                      Revoke QR
                    </button>
                  </div>
                );
              },
            },
          ]}
        />
      )}

      <ConfirmDialog
        open={Boolean(modal)}
        title={
          modal?.kind === 'suspend'
            ? `Suspend ${modal.member.memberNumber}?`
            : modal?.kind === 'terminate'
              ? `Terminate ${modal.member.memberNumber}?`
              : `Revoke QR for ${modal?.member.memberNumber}?`
        }
        description={
          modal?.kind === 'suspend'
            ? 'Expiry clock continues running during suspension; reactivation will not move dates.'
            : modal?.kind === 'terminate'
              ? 'Access is revoked permanently. Terminated memberships cannot be reactivated.'
              : 'The active QR card will immediately stop displaying and scanning.'
        }
        confirmLabel={
          modal?.kind === 'suspend'
            ? 'Suspend Member'
            : modal?.kind === 'terminate'
              ? 'Terminate Member'
              : 'Revoke QR'
        }
        variant="danger"
        busy={busy}
        onConfirm={() => void handleModalConfirm()}
        onClose={() => setModal(null)}
      >
        {modal?.kind === 'terminate' && (
          <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{FORFEITURE_NOTICE}</span>
          </div>
        )}
        <label htmlFor="admin-action-reason" className="block text-sm font-medium text-slate-800">
          Mandatory reason (min 5 chars)
        </label>
        <textarea
          id="admin-action-reason"
          rows={3}
          minLength={5}
          required
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0B1220]"
        />
      </ConfirmDialog>
    </div>
  );
}
