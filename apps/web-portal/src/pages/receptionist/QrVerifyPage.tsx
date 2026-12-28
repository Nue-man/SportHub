import { useState, type FormEvent } from 'react';
import { QrCode } from 'lucide-react';
import { sporthubApi } from '../../api/sporthub';
import { useAuth } from '../../auth/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { Toast, type BannerMessage } from '../../components/Toast';
import {
  ALL_SPORTS,
  SPORT_LABELS,
  type QrVerificationOutcome,
  type QrVerifyResponse,
  type SportCode,
} from '../../types';

const OUTCOME_GUIDE: Array<{ outcome: QrVerificationOutcome; desc: string }> = [
  { outcome: 'VALID', desc: 'Active membership and permitted for the selected sport.' },
  { outcome: 'NOT_ACTIVE', desc: 'Pending approval, awaiting payment, or rejected.' },
  { outcome: 'ACTIVITY_NOT_ALLOWED', desc: 'Active membership, but sport is not in selected plan.' },
  { outcome: 'EXPIRED', desc: 'Membership period has ended; renewal payment required.' },
  { outcome: 'SUSPENDED', desc: 'Suspended by Admin; entry denied.' },
  { outcome: 'TERMINATED', desc: 'Membership permanently terminated.' },
  { outcome: 'INVALID', desc: 'Unknown, revoked, or regenerated token.' },
];

export function QrVerifyPage() {
  const { getValidAccessToken } = useAuth();
  const [activityCode, setActivityCode] = useState<SportCode>('FOOTBALL');
  const [qrInput, setQrInput] = useState('');
  const [result, setResult] = useState<QrVerifyResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<BannerMessage | null>(null);

  const handleVerify = async (e: FormEvent) => {
    e.preventDefault();
    if (!qrInput.trim()) {
      setBanner({ kind: 'error', text: 'Scan or paste an opaque QR token.' });
      return;
    }

    setBusy(true);
    setBanner(null);
    setResult(null);
    try {
      const token = await getValidAccessToken();
      if (!token) throw new Error('Please sign in again.');
      const res = await sporthubApi.verifyQr(token, qrInput.trim(), activityCode);
      setResult(res);
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1220]">QR Entry Verification</h1>
        <p className="mt-1 text-sm text-slate-500">
          Rate-limited (30/min). Verifies SHA-256 token hash against live Lifecycle status (fails closed if Lifecycle is offline).
        </p>
      </div>

      <Toast banner={banner} onDismiss={() => setBanner(null)} />

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white shadow-sm p-6">
          <form onSubmit={handleVerify} className="space-y-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="verify-activity" className="text-sm font-medium text-slate-800">
                Sport activity gate
              </label>
              <select
                id="verify-activity"
                value={activityCode}
                onChange={(e) => setActivityCode(e.target.value as SportCode)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-[#0B1220]"
              >
                {ALL_SPORTS.map((code) => (
                  <option key={code} value={code}>
                    {SPORT_LABELS[code]}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="verify-token" className="text-sm font-medium text-slate-800">
                Scanned / pasted opaque QR token
              </label>
              <input
                id="verify-token"
                type="text"
                required
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="Paste raw opaque token from scanner..."
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-mono text-sm text-[#0B1220]"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-60"
            >
              <QrCode className="h-4 w-4" aria-hidden="true" />
              <span>{busy ? 'Verifying...' : 'Verify Entry Token'}</span>
            </button>
          </form>

          {result && (
            <div
              role="status"
              aria-live="polite"
              className="space-y-2 rounded-xl border border-slate-300 bg-slate-50 p-5"
            >
              <p className="text-xs uppercase tracking-wide text-slate-500">
                Verification Outcome ({SPORT_LABELS[result.activityCode]})
              </p>
              <div className="pt-1">
                <StatusBadge status={result.outcome} />
              </div>
              {result.memberNumber && (
                <p className="text-sm text-slate-800">
                  <strong>{result.fullName ?? 'Member'}</strong> ·{' '}
                  <span className="font-mono text-xs">{result.memberNumber}</span>
                </p>
              )}
            </div>
          )}
        </section>

        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white shadow-sm p-6">
          <h2 className="text-base font-semibold text-[#0B1220]">7 Verification Outcomes</h2>
          <ul className="space-y-2.5">
            {OUTCOME_GUIDE.map((item) => (
              <li
                key={item.outcome}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                  result?.outcome === item.outcome
                    ? 'border-[#1D4ED8] bg-[#EFF6FF]'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <StatusBadge status={item.outcome} />
                <span className="text-xs text-slate-600">{item.desc}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
