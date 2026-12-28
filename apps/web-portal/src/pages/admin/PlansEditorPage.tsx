import { useCallback, useEffect, useState } from 'react';
import { sporthubApi } from '../../api/sporthub';
import { useAuth } from '../../auth/AuthContext';
import { Toast, type BannerMessage } from '../../components/Toast';
import type { MembershipPlan } from '../../types';

export function PlansEditorPage() {
  const { getValidAccessToken } = useAuth();
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [draftPrices, setDraftPrices] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<BannerMessage | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await sporthubApi.getPlans();
      setPlans(list);
      const next: Record<string, string> = {};
      list.forEach((p) => (next[p.id] = String(p.monthlyPrice)));
      setDraftPrices(next);
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (plan: MembershipPlan) => {
    const val = Number(draftPrices[plan.id]);
    if (!Number.isFinite(val) || val < 1) {
      setBanner({ kind: 'error', text: 'Enter a valid monthly price greater than 0.' });
      return;
    }
    setSavingId(plan.id);
    setBanner(null);
    try {
      const token = await getValidAccessToken();
      if (!token) return;
      await sporthubApi.updatePlan(token, plan.id, { monthlyPrice: val });
      setBanner({
        kind: 'success',
        text: `Updated ${plan.name} monthly price to ${val.toLocaleString()} ${plan.currency}. Existing invoices stay frozen at their original price.`,
      });
      await load();
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1220]">Plans &amp; Monthly Prices</h1>
        <p className="mt-1 text-sm text-slate-500">
          Monthly plans only (30-day period). Price updates apply to new invoices only.
        </p>
      </div>

      <Toast banner={banner} onDismiss={() => setBanner(null)} />

      {loading ? (
        <p className="text-sm text-slate-500">Loading plans...</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {plans.map((plan) => (
            <div
              key={plan.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white shadow-sm p-5"
            >
              <div>
                <h2 className="text-lg font-bold text-[#0B1220]">{plan.name}</h2>
                <p className="text-xs text-[#1D4ED8]">
                  Max {plan.activityLimit} sport {plan.activityLimit === 1 ? 'activity' : 'activities'} · 30 days
                </p>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor={`price-${plan.id}`}
                  className="block text-xs font-medium text-slate-600"
                >
                  Monthly price ({plan.currency})
                </label>
                <input
                  id={`price-${plan.id}`}
                  type="number"
                  min={1}
                  step="0.01"
                  value={draftPrices[plan.id] ?? ''}
                  onChange={(e) =>
                    setDraftPrices((prev) => ({ ...prev, [plan.id]: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0B1220]"
                />
              </div>

              <button
                type="button"
                disabled={savingId === plan.id}
                onClick={() => void handleSave(plan)}
                className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
              >
                {savingId === plan.id ? 'Saving...' : 'Save Monthly Price'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
