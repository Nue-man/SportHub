import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Check } from 'lucide-react';

interface QrCardProps {
  token: string;
  memberNumber: string;
  issuedAt: string;
}

export function QrCard({ token, memberNumber, issuedAt }: QrCardProps) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(token, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0B1220', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const copyToken = async () => {
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be blocked on insecure origins
    }
  };

  return (
    <div className="flex flex-col items-center gap-4 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={`SportHub QR membership card for ${memberNumber}`}
            width={220}
            height={220}
            className="block rounded-md"
          />
        ) : (
          <div className="flex h-[220px] w-[220px] items-center justify-center text-xs text-slate-500">
            Generating QR image...
          </div>
        )}
      </div>

      <div className="space-y-1">
        <p className="text-lg font-bold tracking-wide text-[#0B1220]">{memberNumber}</p>
        <p className="text-xs font-semibold text-[#1D4ED8]">Opaque Token · No PII Embedded</p>
        <p className="text-xs text-slate-500">
          Issued {new Date(issuedAt).toLocaleString()}
        </p>
      </div>

      <button
        type="button"
        onClick={copyToken}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-[#0B1220] hover:bg-slate-100"
      >
        {copied ? (
          <>
            <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            <span>Copied for demo scanner</span>
          </>
        ) : (
          <>
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Copy opaque token</span>
          </>
        )}
      </button>
    </div>
  );
}
