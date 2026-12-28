import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export interface BannerMessage {
  kind: 'success' | 'error' | 'info' | 'warning';
  text: string;
}

const STYLES: Record<BannerMessage['kind'], string> = {
  success: 'border-emerald-300 bg-emerald-50 text-emerald-900',
  error: 'border-rose-300 bg-rose-50 text-rose-900',
  warning: 'border-amber-300 bg-amber-50 text-amber-900',
  info: 'border-sky-300 bg-sky-50 text-sky-900',
};

export function Toast({
  banner,
  onDismiss,
}: {
  banner: BannerMessage | null;
  onDismiss?: () => void;
}) {
  if (!banner) return null;

  const Icon =
    banner.kind === 'success'
      ? CheckCircle2
      : banner.kind === 'error' || banner.kind === 'warning'
        ? AlertTriangle
        : Info;

  return (
    <div
      role={banner.kind === 'error' ? 'alert' : 'status'}
      aria-live={banner.kind === 'error' ? 'assertive' : 'polite'}
      className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium ${STYLES[banner.kind]}`}
    >
      <div className="flex items-start gap-2.5">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{banner.text}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss message"
          className="rounded p-0.5 opacity-75 hover:opacity-100"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
