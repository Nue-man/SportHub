import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldOff } from 'lucide-react';
import { ApiError } from '../../api/client';
import { sporthubApi } from '../../api/sporthub';
import { useAuth } from '../../auth/AuthContext';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { QrCard } from '../../components/QrCard';
import { Toast, type BannerMessage } from '../../components/Toast';
import { useMemberContext } from '../../hooks/useMemberContext';
import type { QrDisplayResponse } from '../../types';

export function QrCardPage() {
  const { getValidAccessToken } = useAuth();
  const { loading, member, missingProfile } = useMemberContext();

  const [qr, setQr] = useState<QrDisplayResponse | null>(null);
  const [qrState, setQrState] = useState<'loading' | 'ready' | 'missing' | 'revoked'>('loading');
  const [busy, setBusy] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [banner, setBanner] = useState<BannerMessage | null>(null);

  const fetchQr = useCallback(async () => {
    setQrState('loading');
    try {
      const token = await getValidAccessToken();
      if (!token) return;
      const data = await sporthubApi.getMyQr(token);
      setQr(data);
      setQrState('ready');
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setQr(null);
        setQrState(err.code === 'QR_REVOKED' ? 'revoked' : 'missing');
      } else {
        setBanner({ kind: 'error', text: (err as Error).message });
        setQrState('missing');
      }
    }
  }, [getValidAccessToken]);

  useEffect(() => {
    if (!loading && member) {
      void fetchQr();
    }
  }, [loading, member, fetchQr]);

  const handleGenerate = async () => {
    if (!member) return;
    setBusy(true);
    setBanner(null);
    try {
      const token = await getValidAccessToken();
      if (!token) throw new Error('Please sign in again.');
      const data = await sporthubApi.generateQr(token, member.id);
      setQr(data);
      setQrState('ready');
      setBanner({ kind: 'success', text: 'Your digital QR membership card has been issued.' });
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerate = async () => {
    if (!member) return;
    setBusy(true);
    setBanner(null);
    try {
      const token = await getValidAccessToken();
      if (!token) throw new Error('Please sign in again.');
      const data = await sporthubApi.regenerateQr(token, member.id);
      setQr(data);
      setQrState('ready');
      setConfirmRegen(false);
      setBanner({
        kind: 'success',
        text: 'QR card regenerated. Your previous QR token is now permanently invalid.',
      });
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <p className="text-sm text-slate-500">Loading QR card...</p>;
  if (missingProfile || !member) {
    return (
      <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Complete your member profile first to issue a QR card.
      </p>
    );
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1220]">Digital QR Membership Card</h1>
        <p className="mt-1 text-sm text-slate-500">
          Accessible anytime on any logged-in device. Same QR across renewals; changes only if you regenerate it.
        </p>
      </div>

      <Toast banner={banner} onDismiss={() => setBanner(null)} />

      {qrState === 'loading' && (
        <p className="text-sm text-slate-500">Decrypting your active QR card...</p>
      )}

      {qrState === 'ready' && qr && (
        <div className="space-y-4">
          <QrCard token={qr.token} memberNumber={qr.memberNumber} issuedAt={qr.issuedAt} />
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setConfirmRegen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-white"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Regenerate QR Card</span>
            </button>
          </div>
        </div>
      )}

      {qrState === 'revoked' && (
        <div className="space-y-3 rounded-2xl border border-rose-300 bg-rose-50 p-6 text-center">
          <ShieldOff className="mx-auto h-10 w-10 text-rose-700" aria-hidden="true" />
          <h2 className="text-lg font-bold text-rose-900">QR Card Revoked by Admin</h2>
          <p className="text-sm text-rose-800">
            Your QR token has been revoked and cannot be displayed or accepted at entry gates. Please contact club support.
          </p>
        </div>
      )}

      {qrState === 'missing' && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white shadow-sm p-6 text-center">
          <p className="text-sm text-slate-600">
            You do not have an active QR membership card yet.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={handleGenerate}
            className="rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-60"
          >
            {busy ? 'Generating...' : 'Generate My QR Card'}
          </button>
        </div>
      )}

      <ConfirmDialog
        open={confirmRegen}
        title="Regenerate QR Card?"
        description="Your previous QR code will stop working immediately at all entry gates. Use this only if your phone or card may be lost or shared."
        confirmLabel="Regenerate QR"
        variant="danger"
        busy={busy}
        onConfirm={handleRegenerate}
        onClose={() => setConfirmRegen(false)}
      />
    </div>
  );
}
