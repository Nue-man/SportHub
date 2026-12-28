import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ExternalLink, RefreshCw, ShieldCheck } from 'lucide-react';
import { sporthubApi } from '../../api/sporthub';
import { useAuth } from '../../auth/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { Toast, type BannerMessage } from '../../components/Toast';
import { isRenewalWindowOpen, useMemberContext } from '../../hooks/useMemberContext';
import {
  ALL_SPORTS,
  SPORT_LABELS,
  type Invoice,
  type InvoicePurpose,
  type Payment,
  type SportCode,
} from '../../types';

export function CheckoutPage() {
  const { session, getValidAccessToken } = useAuth();
  const [params] = useSearchParams();
  const { loading, member, missingProfile, membership, latestApplication, plans, refresh } =
    useMemberContext();

  const purpose: InvoicePurpose =
    params.get('purpose') === 'RENEWAL' ||
    (membership && ['ACTIVE', 'EXPIRED', 'SUSPENDED'].includes(membership.status))
      ? 'RENEWAL'
      : 'INITIAL';

  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const [selectedSports, setSelectedSports] = useState<SportCode[]>([]);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<BannerMessage | null>(null);

  useEffect(() => {
    if (!selectedPlanId && plans.length > 0) {
      const preferred =
        membership?.planId ?? latestApplication?.planId ?? plans[0].id;
      setSelectedPlanId(preferred);
    }
    if (selectedSports.length === 0) {
      const initialSports =
        membership?.selectedActivities?.length
          ? membership.selectedActivities
          : latestApplication?.selectedActivities ?? [];
      if (initialSports.length > 0) setSelectedSports(initialSports as SportCode[]);
    }
  }, [plans, membership, latestApplication, selectedPlanId, selectedSports.length]);

  const loadLatestState = useCallback(async () => {
    if (!member) return;
    const token = await getValidAccessToken();
    if (!token) return;
    const invRes = await sporthubApi.listInvoices(token, {
      memberId: member.id,
      status: 'PENDING',
      limit: 5,
    });
    if (invRes.items.length > 0) {
      setInvoice(invRes.items[0]);
      const payRes = await sporthubApi.listPaymentHistory(token, {
        memberId: member.id,
        limit: 10,
      });
      const matched = payRes.items.find((p) => p.invoiceId === invRes.items[0].id);
      if (matched) setPayment(matched);
    }
  }, [member, getValidAccessToken]);

  useEffect(() => {
    void loadLatestState();
  }, [loadLatestState]);

  const activePlan = plans.find((p) => p.id === selectedPlanId) ?? null;
  const renewalCheck = isRenewalWindowOpen(membership);

  const toggleSport = (code: SportCode) => {
    const limit = activePlan?.activityLimit ?? 1;
    setSelectedSports((prev) => {
      if (prev.includes(code)) return prev.filter((c) => c !== code);
      if (prev.length >= limit) return prev;
      return [...prev, code];
    });
  };

  const handleCreateInvoice = async () => {
    if (!member || !membership || !activePlan) return;
    if (selectedSports.length === 0) {
      setBanner({ kind: 'error', text: 'Select at least 1 sport activity.' });
      return;
    }
    setBusy(true);
    setBanner(null);
    try {
      const token = await getValidAccessToken();
      if (!token) throw new Error('Please sign in again.');
      const created = await sporthubApi.createInvoice(token, {
        memberId: member.id,
        membershipId: membership.id,
        planId: activePlan.id,
        purpose,
        selectedActivities: selectedSports,
      });
      setInvoice(created);
      setPayment(null);
      setBanner({
        kind: 'success',
        text: `Invoice created for ${created.amount.toLocaleString()} ${created.currency}.`,
      });
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handlePayChapa = async () => {
    if (!invoice || !member) return;
    setBusy(true);
    setBanner(null);
    try {
      const token = await getValidAccessToken();
      if (!token) throw new Error('Please sign in again.');
      const nameParts = (member.profile?.fullName ?? session?.name ?? 'Member').split(' ');
      const initialized = await sporthubApi.initializePayment(
        token,
        {
          invoiceId: invoice.id,
          email: member.email,
          firstName: nameParts[0],
          lastName: nameParts.slice(1).join(' ') || undefined,
        },
        `pay-init:${invoice.id}`,
      );
      setPayment(initialized);
      setBanner({
        kind: 'info',
        text: 'Chapa Sandbox checkout initialized. Complete payment there, then click Verify Payment on Backend (we never trust redirects as proof).',
      });
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async () => {
    if (!payment) return;
    setBusy(true);
    setBanner(null);
    try {
      const token = await getValidAccessToken();
      if (!token) throw new Error('Please sign in again.');
      const updated = await sporthubApi.verifyPayment(token, payment.id);
      setPayment(updated);
      await refresh();
      if (updated.status === 'SUCCESS') {
        setBanner({
          kind:
            updated.activationDelivery?.activationStatus === 'DELIVERED'
              ? 'success'
              : 'warning',
          text:
            updated.activationDelivery?.activationStatus === 'DELIVERED'
              ? 'Payment verified and membership activated!'
              : 'Payment succeeded! Activation is pending/retrying automatically — you will not be charged again.',
        });
      } else {
        setBanner({ kind: 'info', text: `Verification returned status: ${updated.status}` });
      }
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshPayment = async () => {
    if (!payment) return;
    const token = await getValidAccessToken();
    if (!token) return;
    const updated = await sporthubApi.getPayment(token, payment.id);
    setPayment(updated);
    await refresh();
  };

  if (loading) return <p className="text-sm text-slate-500">Loading checkout...</p>;

  if (missingProfile || !membership) {
    return (
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6">
        <p className="text-sm text-slate-600">
          Submit a monthly application and wait for Admin approval before checkout.
        </p>
        <Link to="/member" className="text-sm font-semibold text-[#1D4ED8] hover:underline">
          Back to Member Home
        </Link>
      </div>
    );
  }

  const canCreateInvoice =
    purpose === 'INITIAL'
      ? membership.status === 'AWAITING_PAYMENT'
      : renewalCheck.allowed;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1220]">
            Chapa Sandbox Checkout ({purpose})
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Payment success and membership activation are tracked as separate states.
          </p>
        </div>
        <StatusBadge status={membership.status} />
      </div>

      <Toast banner={banner} onDismiss={() => setBanner(null)} />

      {!invoice && (
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white shadow-sm p-6">
          <h2 className="text-base font-semibold text-[#0B1220]">Prepare Monthly Invoice</h2>

          {!canCreateInvoice && (
            <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              {purpose === 'INITIAL'
                ? `Initial invoice requires status AWAITING_PAYMENT (current: ${membership.status}).`
                : renewalCheck.reason}
            </p>
          )}

          <div className="space-y-3">
            <label htmlFor="checkout-plan" className="block text-sm font-medium text-slate-800">
              Monthly plan
            </label>
            <select
              id="checkout-plan"
              value={selectedPlanId}
              onChange={(e) => {
                setSelectedPlanId(e.target.value);
                const next = plans.find((p) => p.id === e.target.value);
                if (next && selectedSports.length > next.activityLimit) {
                  setSelectedSports((prev) => prev.slice(0, next.activityLimit));
                }
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-[#0B1220]"
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {p.monthlyPrice.toLocaleString()} {p.currency} / 30 days (up to {p.activityLimit})
                </option>
              ))}
            </select>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-800">
              Sports ({selectedSports.length} / {activePlan?.activityLimit ?? 1})
            </legend>
            <div className="flex flex-wrap gap-2">
              {ALL_SPORTS.map((code) => {
                const checked = selectedSports.includes(code);
                const disabled = !checked && selectedSports.length >= (activePlan?.activityLimit ?? 1);
                return (
                  <label
                    key={code}
                    className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${
                      checked
                        ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                        : disabled
                          ? 'cursor-not-allowed border-slate-200 text-slate-500'
                          : 'border-slate-300 text-slate-800'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => toggleSport(code)}
                      className="h-3.5 w-3.5 accent-[#1D4ED8]"
                    />
                    <span>{SPORT_LABELS[code]}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <button
            type="button"
            disabled={busy || !canCreateInvoice}
            onClick={handleCreateInvoice}
            className="rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
          >
            {busy ? 'Creating...' : 'Create Invoice'}
          </button>
        </section>
      )}

      {invoice && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white shadow-sm p-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#0B1220]">Invoice Summary</h2>
              <p className="font-mono text-xs text-slate-500">{invoice.id}</p>
            </div>
            <StatusBadge status={invoice.status} />
          </div>

          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-slate-500">Purpose</dt>
              <dd className="font-semibold text-[#0B1220]">{invoice.purpose}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Amount (Frozen)</dt>
              <dd className="font-bold text-[#1D4ED8]">
                {invoice.amount.toLocaleString()} {invoice.currency}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Selected Sports</dt>
              <dd className="text-slate-800">
                {invoice.selectedActivities.map((s) => SPORT_LABELS[s] ?? s).join(', ')}
              </dd>
            </div>
          </dl>

          {!payment && (
            <button
              type="button"
              disabled={busy}
              onClick={handlePayChapa}
              className="rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-60"
            >
              {busy
                ? 'Initializing...'
                : `Pay ${invoice.amount.toLocaleString()} ${invoice.currency} with Chapa Sandbox`}
            </button>
          )}
        </section>
      )}

      {payment && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white shadow-sm p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#0B1220]">Transaction &amp; Activation Status</h2>
              <p className="font-mono text-xs text-slate-500">txRef: {payment.txRef}</p>
            </div>
            <button
              type="button"
              onClick={handleRefreshPayment}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-white"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs text-slate-500">Payment Status (C4)</p>
              <div className="mt-2">
                <StatusBadge status={payment.status} label={`Payment: ${payment.status}`} />
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs text-slate-500">Activation Status (C2 Sync)</p>
              <div className="mt-2">
                {payment.activationDelivery ? (
                  <StatusBadge
                    status={payment.activationDelivery.activationStatus}
                    label={`Activation: ${payment.activationDelivery.activationStatus}`}
                  />
                ) : (
                  <span className="text-xs text-slate-500">Starts after payment verification</span>
                )}
              </div>
              {payment.activationDelivery?.lastError && (
                <p className="mt-2 text-xs text-amber-800">
                  Attempt {payment.activationDelivery.attemptCount}/{payment.activationDelivery.maxAttempts}:{' '}
                  {payment.activationDelivery.lastError}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            {payment.checkoutUrl && payment.status === 'PENDING' && (
              <a
                href={payment.checkoutUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-2 text-sm font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE]"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                <span>Open Chapa Sandbox Checkout</span>
              </a>
            )}
            <button
              type="button"
              disabled={busy || payment.status === 'SUCCESS'}
              onClick={handleVerify}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>{busy ? 'Verifying...' : 'Verify Payment on Backend'}</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
