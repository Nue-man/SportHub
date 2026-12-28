import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { sporthubApi } from '../../api/sporthub';
import { useAuth } from '../../auth/AuthContext';
import { Toast, type BannerMessage } from '../../components/Toast';
import { useMemberContext } from '../../hooks/useMemberContext';
import { ALL_SPORTS, SPORT_LABELS, type SportCode } from '../../types';

export function PlanSelectPage() {
  const { getValidAccessToken } = useAuth();
  const navigate = useNavigate();
  const { loading, member, missingProfile, membership, plans, refresh } =
    useMemberContext();

  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const [selectedSports, setSelectedSports] = useState<SportCode[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<BannerMessage | null>(null);

  useEffect(() => {
    if (!selectedPlanId && plans.length > 0) {
      setSelectedPlanId(plans[0].id);
    }
  }, [plans, selectedPlanId]);

  const activePlan = plans.find((p) => p.id === selectedPlanId) ?? null;
  const maxSports = activePlan?.activityLimit ?? 1;

  const handlePlanChange = (planId: string) => {
    setSelectedPlanId(planId);
    const nextPlan = plans.find((p) => p.id === planId);
    if (nextPlan && selectedSports.length > nextPlan.activityLimit) {
      setSelectedSports((prev) => prev.slice(0, nextPlan.activityLimit));
    }
  };

  const toggleSport = (code: SportCode) => {
    setSelectedSports((prev) => {
      if (prev.includes(code)) return prev.filter((item) => item !== code);
      if (prev.length >= maxSports) return prev;
      return [...prev, code];
    });
  };

  const lockedStatus =
    membership &&
    ['PENDING_APPROVAL', 'AWAITING_PAYMENT', 'ACTIVE', 'SUSPENDED'].includes(
      membership.status,
    );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!member || !activePlan) return;
    if (selectedSports.length === 0) {
      setBanner({ kind: 'error', text: 'Select at least 1 sport activity.' });
      return;
    }

    setSubmitting(true);
    setBanner(null);
    try {
      const token = await getValidAccessToken();
      if (!token) throw new Error('Please sign in again.');
      await sporthubApi.submitApplication(token, {
        memberId: member.id,
        planId: activePlan.id,
        selectedActivities: selectedSports,
      });
      setBanner({
        kind: 'success',
        text: 'Monthly application submitted! It is now PENDING_APPROVAL.',
      });
      await refresh();
      setTimeout(() => navigate('/member'), 1000);
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <p className="text-sm text-slate-500">Loading plans...</p>;

  if (missingProfile) {
    return (
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6">
        <p className="text-sm text-slate-600">Complete your member profile first.</p>
        <Link to="/profile" className="text-sm font-semibold text-[#1D4ED8] hover:underline">
          Go to Profile Setup
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1220]">Select Monthly Plan &amp; Sports</h1>
        <p className="mt-1 text-sm text-slate-500">
          30-day period · Monthly only. Selected sports remain fixed until the period expires.
        </p>
      </div>

      <Toast banner={banner} onDismiss={() => setBanner(null)} />

      {lockedStatus && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          Your current membership status is <strong>{membership.status}</strong>. You cannot submit a new application while it is active, suspended, or pending. Use{' '}
          <Link to="/member" className="font-semibold underline">
            Member Home
          </Link>{' '}
          for checkout or renewal.
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-slate-800">
            1. Choose a monthly plan
          </legend>
          <div className="grid gap-4 md:grid-cols-3">
            {plans.map((plan) => {
              const checked = plan.id === selectedPlanId;
              return (
                <label
                  key={plan.id}
                  className={`flex cursor-pointer flex-col justify-between rounded-2xl border p-5 transition ${
                    checked
                      ? 'border-[#1D4ED8] bg-[#EFF6FF]'
                      : 'border-slate-200 bg-white shadow-sm hover:border-[#1D4ED8]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-base font-bold text-[#0B1220]">{plan.name}</span>
                      <p className="mt-1 text-xs text-[#1D4ED8]">
                        {plan.activityLimit} sport {plan.activityLimit === 1 ? 'activity' : 'activities'}
                      </p>
                    </div>
                    <input
                      type="radio"
                      name="planId"
                      value={plan.id}
                      checked={checked}
                      onChange={() => handlePlanChange(plan.id)}
                      className="h-4 w-4 accent-[#1D4ED8]"
                    />
                  </div>
                  <p className="mt-5 text-xl font-bold text-[#0B1220]">
                    {plan.monthlyPrice.toLocaleString()} {plan.currency}
                    <span className="text-xs font-normal text-slate-500"> / 30 days</span>
                  </p>
                </label>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <legend className="text-sm font-semibold text-slate-800">
              2. Pick your sport activities
            </legend>
            <span className="rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-0.5 text-xs font-semibold text-[#1D4ED8]">
              {selectedSports.length} / {maxSports} sports selected
            </span>
          </div>

          <div className="flex flex-wrap gap-3">
            {ALL_SPORTS.map((code) => {
              const checked = selectedSports.includes(code);
              const disabled = !checked && selectedSports.length >= maxSports;
              return (
                <label
                  key={code}
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition ${
                    checked
                      ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                      : disabled
                        ? 'cursor-not-allowed border-slate-200 bg-slate-50 text-slate-500'
                        : 'border-slate-300 bg-white text-slate-800 hover:border-[#1D4ED8]'
                  }`}
                >
                  <input
                    type="checkbox"
                    name="selectedActivities"
                    value={code}
                    checked={checked}
                    disabled={disabled}
                    onChange={() => toggleSport(code)}
                    className="h-4 w-4 accent-[#1D4ED8]"
                  />
                  <span>{SPORT_LABELS[code]}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting || Boolean(lockedStatus) || !activePlan}
            className="rounded-lg bg-[#1D4ED8] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#1E3A8A] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? 'Submitting...' : 'Submit Monthly Application'}
          </button>
        </div>
      </form>
    </div>
  );
}
