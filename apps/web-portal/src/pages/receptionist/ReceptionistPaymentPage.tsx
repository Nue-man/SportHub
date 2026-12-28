import { useState, type FormEvent } from 'react';
import { Search } from 'lucide-react';
import { sporthubApi } from '../../api/sporthub';
import { useAuth } from '../../auth/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { Toast, type BannerMessage } from '../../components/Toast';
import type { Payment } from '../../types';

export function ReceptionistPaymentPage() {
  const { getValidAccessToken } = useAuth();
  const [txRef, setTxRef] = useState('');
  const [payment, setPayment] = useState<Payment | null>(null);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<BannerMessage | null>(null);

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    if (!txRef.trim()) return;
    setBusy(true);
    setBanner(null);
    setPayment(null);
    try {
      const token = await getValidAccessToken();
      if (!token) throw new Error('Please sign in again.');
      const res = await sporthubApi.getPaymentByTxRef(token, txRef.trim());
      setPayment(res);
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1220]">Payment Status Lookup</h1>
        <p className="mt-1 text-sm text-slate-500">
          Look up a single Chapa transaction by reference. Revenue totals and financial exports are restricted to ADMIN.
        </p>
      </div>

      <Toast banner={banner} onDismiss={() => setBanner(null)} />

      <search>
        <form onSubmit={handleLookup} className="flex flex-wrap gap-2">
          <label htmlFor="tx-lookup" className="sr-only">
            Transaction reference (txRef)
          </label>
          <input
            id="tx-lookup"
            type="search"
            required
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="SH-PAY-..."
            value={txRef}
            onChange={(e) => setTxRef(e.target.value)}
            className="min-w-[260px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-[#0B1220]"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-60"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>{busy ? 'Checking...' : 'Check Status'}</span>
          </button>
        </form>
      </search>

      {payment && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white shadow-sm p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs text-slate-600">{payment.txRef}</span>
            <StatusBadge status={payment.status} label={`Payment: ${payment.status}`} />
          </div>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-slate-500">Activation Status</dt>
              <dd className="mt-1">
                {payment.activationDelivery ? (
                  <StatusBadge status={payment.activationDelivery.activationStatus} />
                ) : (
                  <span className="text-xs text-slate-500">Not queued yet</span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Created At</dt>
              <dd className="mt-1 text-slate-800">
                {new Date(payment.createdAt).toLocaleString()}
              </dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}
