import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Check } from 'lucide-react';
import { sporthubApi } from '../../api/sporthub';
import { useAuth } from '../../auth/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { Toast, type BannerMessage } from '../../components/Toast';
import { useMemberContext } from '../../hooks/useMemberContext';
import { FORFEITURE_NOTICE, type ExitRequest, type NotificationItem } from '../../types';

export function ExitNotificationsPage() {
  const { getValidAccessToken } = useAuth();
  const { loading, membership } = useMemberContext();

  const [reason, setReason] = useState('');
  const [exitRequests, setExitRequests] = useState<ExitRequest[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<BannerMessage | null>(null);

  const loadData = useCallback(async () => {
    const token = await getValidAccessToken();
    if (!token) return;
    const [notifRes, exitRes] = await Promise.allSettled([
      sporthubApi.getMyNotifications(token, false),
      membership
        ? sporthubApi.listExitRequests(token, { membershipId: membership.id, limit: 10 })
        : Promise.resolve({ items: [], total: 0, limit: 10, offset: 0 }),
    ]);
    if (notifRes.status === 'fulfilled') setNotifications(notifRes.value.items);
    if (exitRes.status === 'fulfilled') setExitRequests(exitRes.value.items);
  }, [getValidAccessToken, membership]);

  useEffect(() => {
    if (!loading) void loadData();
  }, [loading, loadData]);

  const handleExitSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!membership) return;
    setBusy(true);
    setBanner(null);
    try {
      const token = await getValidAccessToken();
      if (!token) throw new Error('Please sign in again.');
      await sporthubApi.submitExitRequest(token, membership.id, reason.trim());
      setReason('');
      setBanner({
        kind: 'success',
        text: 'Exit request submitted (EXIT_PENDING). Your access continues until Admin decides.',
      });
      await loadData();
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const markRead = async (id: string) => {
    try {
      const token = await getValidAccessToken();
      if (!token) return;
      await sporthubApi.markNotificationRead(token, id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
      );
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    }
  };

  const hasPendingExit = exitRequests.some((r) => r.status === 'EXIT_PENDING');
  const cannotExit =
    !membership || ['TERMINATED', 'REJECTED'].includes(membership.status) || hasPendingExit;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1220]">Exit Request &amp; Notifications</h1>
        <p className="mt-1 text-sm text-slate-500">
          Request membership exit or view your SportHub alerts and T-7 / T-3 / T-0 reminders.
        </p>
      </div>

      <Toast banner={banner} onDismiss={() => setBanner(null)} />

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white shadow-sm p-6">
          <h2 className="text-lg font-semibold text-[#0B1220]">Request Membership Exit</h2>

          <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{FORFEITURE_NOTICE}</span>
          </div>

          <form onSubmit={handleExitSubmit} className="space-y-3">
            <label htmlFor="exit-reason" className="block text-sm font-medium text-slate-800">
              Reason for leaving <span aria-hidden="true" className="text-rose-600">*</span>
            </label>
            <textarea
              id="exit-reason"
              name="reason"
              rows={3}
              required
              minLength={5}
              maxLength={300}
              disabled={cannotExit}
              placeholder="Tell us why you want to end your membership..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[#0B1220] disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={busy || cannotExit}
              className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {busy ? 'Submitting...' : hasPendingExit ? 'Exit Request Pending' : 'Submit Exit Request'}
            </button>
          </form>

          {exitRequests.length > 0 && (
            <div className="space-y-2 border-t border-slate-200 pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Your Exit Requests
              </h3>
              {exitRequests.map((req) => (
                <div
                  key={req.id}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge status={req.status} />
                    <span className="text-xs text-slate-500">
                      {new Date(req.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-600">{req.reason}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white shadow-sm p-6">
          <h2 className="text-lg font-semibold text-[#0B1220]">Notifications Inbox</h2>
          {notifications.length === 0 ? (
            <p className="text-sm text-slate-500">No notifications yet.</p>
          ) : (
            <ul className="space-y-3">
              {notifications.map((n) => (
                <li
                  key={n.id}
                  className={`rounded-xl border p-4 ${
                    n.isRead
                      ? 'border-slate-200 bg-slate-50'
                      : 'border-[#BFDBFE] bg-[#EFF6FF]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[#1D4ED8]">{n.eventType}</p>
                      <h3 className="text-sm font-semibold text-white">{n.subject}</h3>
                    </div>
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={() => void markRead(n.id)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 text-xs text-slate-800 hover:bg-white"
                      >
                        <Check className="h-3 w-3" aria-hidden="true" />
                        <span>Mark read</span>
                      </button>
                    )}
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600">{n.body}</p>
                  <p className="mt-2 text-[11px] text-slate-500">
                    {new Date(n.createdAt).toLocaleString()}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
