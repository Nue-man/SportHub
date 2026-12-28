import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  CreditCard,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { ReactNode } from 'react';

type Tone = 'emerald' | 'amber' | 'sky' | 'rose' | 'slate';

const TONE_STYLES: Record<Tone, string> = {
  emerald: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  amber: 'border-amber-300 bg-amber-50 text-amber-800',
  sky: 'border-sky-300 bg-sky-50 text-sky-800',
  rose: 'border-rose-300 bg-rose-50 text-rose-800',
  slate: 'border-slate-300 bg-slate-100 text-slate-700',
};

function resolveBadge(status: string): { tone: Tone; icon: ReactNode } {
  const s = status.toUpperCase();
  const cls = 'h-3.5 w-3.5 shrink-0';

  if (['ACTIVE', 'VALID', 'DELIVERED', 'SUCCESS', 'PAID', 'APPROVED', 'EXIT_APPROVED'].includes(s)) {
    return { tone: 'emerald', icon: <CheckCircle2 className={cls} aria-hidden="true" /> };
  }
  if (['AWAITING_PAYMENT'].includes(s)) {
    return { tone: 'sky', icon: <CreditCard className={cls} aria-hidden="true" /> };
  }
  if (['RETRYING'].includes(s)) {
    return { tone: 'amber', icon: <RefreshCw className={cls} aria-hidden="true" /> };
  }
  if (['PENDING_APPROVAL', 'PENDING', 'EXIT_PENDING'].includes(s)) {
    return { tone: 'amber', icon: <Clock className={cls} aria-hidden="true" /> };
  }
  if (['NOT_ACTIVE', 'ACTIVITY_NOT_ALLOWED'].includes(s)) {
    return { tone: 'amber', icon: <AlertTriangle className={cls} aria-hidden="true" /> };
  }
  if (['SUSPENDED', 'TERMINATED'].includes(s)) {
    return { tone: 'rose', icon: <Ban className={cls} aria-hidden="true" /> };
  }
  if (['EXPIRED', 'FAILED', 'FAILED_NEEDS_RETRY', 'INVALID', 'REJECTED', 'EXIT_REJECTED', 'CANCELLED'].includes(s)) {
    return {
      tone: 'rose',
      icon: s === 'FAILED_NEEDS_RETRY'
        ? <ShieldAlert className={cls} aria-hidden="true" />
        : <XCircle className={cls} aria-hidden="true" />,
    };
  }
  return { tone: 'slate', icon: <Clock className={cls} aria-hidden="true" /> };
}

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const { tone, icon } = resolveBadge(status);
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide ${TONE_STYLES[tone]}`}
    >
      {icon}
      <span>{label ?? status}</span>
    </span>
  );
}
