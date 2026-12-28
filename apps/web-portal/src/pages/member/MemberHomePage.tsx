import { Link } from 'react-router-dom';
import { Calendar, CreditCard, QrCode, RefreshCw, Bell, ArrowRight } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { Toast } from '../../components/Toast';
import { isRenewalWindowOpen, useMemberContext } from '../../hooks/useMemberContext';
import { SPORT_LABELS, type SportCode } from '../../types';

export function MemberHomePage() {
  const { loading, error, member, missingProfile, membership, latestApplication, plans } =
    useMemberContext();

  if (loading) {
    return <p className="text-sm text-slate-500">Loading your membership...</p>;
  }

  if (missingProfile) {
    return (
      <div className="mx-auto max-w-xl space-y-4 rounded-2xl border border-[#BFDBFE] bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold text-[#0B1220]">Welcome to SportHub</h1>
        <p className="text-sm text-slate-600">
          Complete your member profile first so you can pick a monthly plan and sports.
        </p>
        <Link
          to="/profile"
          className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A]"
        >
          <span>Complete Profile</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  const renewal = isRenewalWindowOpen(membership);
  const currentPlan = plans.find(
    (p) => p.id === (membership?.planId ?? latestApplication?.planId),
  );
  const selectedActivities = (
    membership?.selectedActivities?.length
      ? membership.selectedActivities
      : latestApplication?.selectedActivities ?? []
  ) as SportCode[];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1220]">
            Hello, {member?.profile?.fullName ?? member?.email}
          </h1>
          <p className="text-sm text-slate-500">
            Member #{member?.memberNumber} · {member?.email}
          </p>
        </div>
        {membership ? (
          <StatusBadge status={membership.status} />
        ) : (
          <StatusBadge status="PENDING" label="NO APPLICATION" />
        )}
      </div>

      {error && <Toast banner={{ kind: 'error', text: error }} />}

      <section className="grid gap-4 md:grid-cols-2">
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white shadow-sm p-6">
          <h2 className="text-base font-semibold text-[#0B1220]">Membership Status</h2>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-slate-500">Plan (Monthly · 30d)</dt>
              <dd className="mt-0.5 font-semibold text-[#0B1220]">
                {currentPlan?.name ?? 'Not selected'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Expiry Date</dt>
              <dd className="mt-0.5 flex items-center gap-1.5 font-semibold text-[#0B1220]">
                <Calendar className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                {membership?.expiryDate
                  ? new Date(membership.expiryDate).toLocaleDateString()
                  : '—'}
              </dd>
            </div>
          </dl>

          <div>
            <p className="text-xs text-slate-500">Selected Sports</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {selectedActivities.length > 0 ? (
                selectedActivities.map((code) => (
                  <span
                    key={code}
                    className="rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-0.5 text-xs font-medium text-[#1D4ED8]"
                  >
                    {SPORT_LABELS[code] ?? code}
                  </span>
                ))
              ) : (
                <span className="text-xs text-slate-500">None selected yet.</span>
              )}
            </div>
          </div>

          {membership?.status === 'SUSPENDED' && (
            <p className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800">
              Your membership is SUSPENDED ({membership.suspensionReason ?? 'policy hold'}).
              Expiry clock keeps running; renewal payment does not automatically reactivate access.
            </p>
          )}
          {membership?.status === 'TERMINATED' && (
            <p className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800">
              Your membership is TERMINATED and cannot be reactivated.
            </p>
          )}
        </div>

        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white shadow-sm p-6">
          <div className="space-y-2">
            <h2 className="text-base font-semibold text-[#0B1220]">Next Action</h2>
            {!membership || membership.status === 'REJECTED' ? (
              <p className="text-sm text-slate-600">
                Choose a monthly plan and pick your permitted sports to submit an application.
              </p>
            ) : membership.status === 'PENDING_APPROVAL' ? (
              <p className="text-sm text-amber-800">
                Your application is awaiting Admin approval before payment opens.
              </p>
            ) : membership.status === 'AWAITING_PAYMENT' ? (
              <p className="text-sm text-sky-800">
                Approved! Proceed to Chapa Sandbox checkout to activate your 30-day membership.
              </p>
            ) : (
              <p className="text-sm text-slate-600">{renewal.reason}</p>
            )}
          </div>

          <div className="flex flex-wrap gap-3">
            {(!membership || membership.status === 'REJECTED') && (
              <Link
                to="/member/plans"
                className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A]"
              >
                Choose Monthly Plan
              </Link>
            )}
            {membership?.status === 'AWAITING_PAYMENT' && (
              <Link
                to="/member/checkout?purpose=INITIAL"
                className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A]"
              >
                <CreditCard className="h-4 w-4" aria-hidden="true" />
                <span>Proceed to Checkout</span>
              </Link>
            )}
            {membership && ['ACTIVE', 'EXPIRED', 'SUSPENDED'].includes(membership.status) && (
              renewal.allowed ? (
                <Link
                  to="/member/checkout?purpose=RENEWAL"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A]"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>Renew Monthly Plan</span>
                </Link>
              ) : (
                <button
                  type="button"
                  disabled
                  title={renewal.reason}
                  className="inline-flex cursor-not-allowed items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-500"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>Renew Locked Until T-7</span>
                </button>
              )
            )}
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        <Link
          to="/member/qr"
          className="rounded-xl border border-slate-200 bg-white shadow-sm p-4 transition hover:border-[#1D4ED8]"
        >
          <QrCode className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
          <p className="mt-2 font-semibold text-[#0B1220]">Digital QR Card</p>
          <p className="text-xs text-slate-500">Show on any device or regenerate if lost.</p>
        </Link>
        <Link
          to="/member/payments"
          className="rounded-xl border border-slate-200 bg-white shadow-sm p-4 transition hover:border-[#1D4ED8]"
        >
          <CreditCard className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
          <p className="mt-2 font-semibold text-[#0B1220]">Payment History</p>
          <p className="text-xs text-slate-500">View Chapa payment and activation states.</p>
        </Link>
        <Link
          to="/member/exit"
          className="rounded-xl border border-slate-200 bg-white shadow-sm p-4 transition hover:border-[#1D4ED8]"
        >
          <Bell className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
          <p className="mt-2 font-semibold text-[#0B1220]">Exit Request &amp; Inbox</p>
          <p className="text-xs text-slate-500">T-7/T-3/T-0 reminders and exit requests.</p>
        </Link>
      </section>
    </div>
  );
}
