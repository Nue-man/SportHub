import { useEffect, useState, type FormEvent } from 'react';
import { sporthubApi } from '../../api/sporthub';
import { useAuth } from '../../auth/AuthContext';
import { Toast, type BannerMessage } from '../../components/Toast';
import { ALL_SPORTS, SPORT_LABELS, type MembershipPlan, type SportCode } from '../../types';

export function AssistedRegisterPage() {
  const { getValidAccessToken } = useAuth();
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [address, setAddress] = useState('');
  const [submitApp, setSubmitApp] = useState(true);
  const [planId, setPlanId] = useState('');
  const [selectedSports, setSelectedSports] = useState<SportCode[]>([]);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<BannerMessage | null>(null);

  useEffect(() => {
    sporthubApi
      .getPlans()
      .then((list) => {
        setPlans(list);
        if (list.length > 0) setPlanId(list[0].id);
      })
      .catch(() => {});
  }, []);

  const activePlan = plans.find((p) => p.id === planId);

  const toggleSport = (code: SportCode) => {
    const max = activePlan?.activityLimit ?? 1;
    setSelectedSports((prev) => {
      if (prev.includes(code)) return prev.filter((c) => c !== code);
      if (prev.length >= max) return prev;
      return [...prev, code];
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitApp && selectedSports.length === 0) {
      setBanner({ kind: 'error', text: 'Select at least 1 sport for the monthly application.' });
      return;
    }

    setBusy(true);
    setBanner(null);
    try {
      const token = await getValidAccessToken();
      if (!token) throw new Error('Please sign in again.');
      const member = await sporthubApi.registerMember(token, {
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        emergencyContact: emergencyContact.trim() || undefined,
        address: address.trim() || undefined,
      });

      if (submitApp && planId) {
        await sporthubApi.submitApplication(token, {
          memberId: member.id,
          planId,
          selectedActivities: selectedSports,
        });
      }

      setBanner({
        kind: 'success',
        text: `Registered ${member.profile?.fullName ?? member.email} (${member.memberNumber})${submitApp ? ' and submitted application for Admin approval.' : '.'}`,
      });
      setFullName('');
      setEmail('');
      setPhone('');
      setEmergencyContact('');
      setAddress('');
      setSelectedSports([]);
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1220]">Assisted Member Registration</h1>
        <p className="mt-1 text-sm text-slate-500">
          Register a walk-in member and optionally submit their monthly plan application.
        </p>
      </div>

      <Toast banner={banner} onDismiss={() => setBanner(null)} />

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white shadow-sm p-6"
      >
        <div className="flex flex-col gap-1.5">
          <label htmlFor="walkin-name" className="text-sm font-medium text-slate-800">
            Full name <span aria-hidden="true" className="text-rose-600">*</span>
          </label>
          <input
            id="walkin-name"
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-[#0B1220]"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="walkin-email" className="text-sm font-medium text-slate-800">
            Email <span aria-hidden="true" className="text-rose-600">*</span>
          </label>
          <input
            id="walkin-email"
            type="email"
            required
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-[#0B1220]"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="walkin-phone" className="text-sm font-medium text-slate-800">
              Phone
            </label>
            <input
              id="walkin-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-[#0B1220]"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="walkin-emergency" className="text-sm font-medium text-slate-800">
              Emergency contact
            </label>
            <input
              id="walkin-emergency"
              type="text"
              value={emergencyContact}
              onChange={(e) => setEmergencyContact(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-[#0B1220]"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="walkin-address" className="text-sm font-medium text-slate-800">
            Address
          </label>
          <textarea
            id="walkin-address"
            rows={2}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-[#0B1220]"
          />
        </div>

        <label className="flex items-center gap-2 pt-2 text-sm text-slate-800">
          <input
            type="checkbox"
            checked={submitApp}
            onChange={(e) => setSubmitApp(e.target.checked)}
            className="h-4 w-4 accent-[#1D4ED8]"
          />
          <span>Also submit monthly plan application (PENDING_APPROVAL)</span>
        </label>

        {submitApp && plans.length > 0 && (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <label htmlFor="walkin-plan" className="block text-sm font-medium text-slate-800">
              Monthly plan
            </label>
            <select
              id="walkin-plan"
              value={planId}
              onChange={(e) => {
                setPlanId(e.target.value);
                const next = plans.find((p) => p.id === e.target.value);
                if (next && selectedSports.length > next.activityLimit) {
                  setSelectedSports((prev) => prev.slice(0, next.activityLimit));
                }
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0B1220]"
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {p.monthlyPrice.toLocaleString()} {p.currency} / 30d (max {p.activityLimit})
                </option>
              ))}
            </select>

            <fieldset className="space-y-2">
              <legend className="text-xs font-medium text-slate-600">
                Sports ({selectedSports.length} / {activePlan?.activityLimit ?? 1})
              </legend>
              <div className="flex flex-wrap gap-2">
                {ALL_SPORTS.map((code) => {
                  const checked = selectedSports.includes(code);
                  const disabled =
                    !checked && selectedSports.length >= (activePlan?.activityLimit ?? 1);
                  return (
                    <label
                      key={code}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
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
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-60"
        >
          {busy ? 'Registering...' : 'Register Member'}
        </button>
      </form>
    </div>
  );
}
