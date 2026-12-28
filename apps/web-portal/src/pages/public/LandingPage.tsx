import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { sporthubApi } from '../../api/sporthub';
import { useAuth } from '../../auth/AuthContext';
import { defaultHomeForRoles } from '../../auth/oidc';
import { KEYCLOAK_URL } from '../../config';
import { ALL_SPORTS, SPORT_LABELS, type MembershipPlan } from '../../types';

interface ServiceStatus {
  key: string;
  label: string;
  owner: string;
  port: number;
  state: 'checking' | 'ok' | 'down';
}

const FALLBACK_PLANS: MembershipPlan[] = [
  {
    id: 'basic',
    code: 'BASIC',
    name: 'Basic',
    activityLimit: 1,
    monthlyPrice: 1000,
    currency: 'ETB',
    active: true,
    durationDays: 30,
    allowedActivities: ALL_SPORTS,
  },
  {
    id: 'standard',
    code: 'STANDARD',
    name: 'Standard',
    activityLimit: 3,
    monthlyPrice: 2000,
    currency: 'ETB',
    active: true,
    durationDays: 30,
    allowedActivities: ALL_SPORTS,
  },
  {
    id: 'premium',
    code: 'PREMIUM',
    name: 'Premium',
    activityLimit: 5,
    monthlyPrice: 3000,
    currency: 'ETB',
    active: true,
    durationDays: 30,
    allowedActivities: ALL_SPORTS,
  },
];

const INITIAL_SERVICES: ServiceStatus[] = [
  { key: 'member', label: 'C1 · Member Registration & QR', owner: 'Mekdelawit Belay', port: 3001, state: 'checking' },
  { key: 'lifecycle', label: 'C2 · Membership Lifecycle', owner: 'Nueman Mohammednur', port: 3002, state: 'checking' },
  { key: 'billing', label: 'C3 · Plans & Billing', owner: 'Meskerem Fekede', port: 3003, state: 'checking' },
  { key: 'payment', label: 'C4 · Payment Adapter (Chapa)', owner: 'Lamrot Hiwote', port: 3004, state: 'checking' },
  { key: 'notification', label: 'C5 · Notification Management', owner: 'Mery Demissie', port: 3005, state: 'checking' },
  { key: 'report', label: 'C6 · Report Management', owner: 'Liben Gebremedhin', port: 3006, state: 'checking' },
];

export function LandingPage() {
  const { isAuthenticated, session, login, register } = useAuth();
  const [plans, setPlans] = useState<MembershipPlan[]>(FALLBACK_PLANS);
  const [services, setServices] = useState<ServiceStatus[]>(INITIAL_SERVICES);

  useEffect(() => {
    let active = true;
    sporthubApi
      .getPlans()
      .then((data) => {
        if (active && Array.isArray(data) && data.length > 0) setPlans(data);
      })
      .catch(() => {});

    INITIAL_SERVICES.forEach(async (svc) => {
      try {
        await sporthubApi.healthCheck(svc.key);
        if (!active) return;
        setServices((prev) =>
          prev.map((item) => (item.key === svc.key ? { ...item, state: 'ok' } : item)),
        );
      } catch {
        if (!active) return;
        setServices((prev) =>
          prev.map((item) => (item.key === svc.key ? { ...item, state: 'down' } : item)),
        );
      }
    });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-10">
      {/* Dark Stadium Hero matching Option 1 Keycloak Theme & Figma Screen 01 */}
      <section className="rounded-3xl bg-[#0B1220] p-8 text-white shadow-lg sm:p-12">
        <div className="max-w-2xl space-y-5">
          <span className="inline-flex items-center gap-2 rounded-full border border-sky-300/60 bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-700" aria-hidden="true" />
            Multi-Sport Academy &amp; Club · SWEG5107
          </span>
          <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-5xl">
            Choose your sports, pay monthly, enter with QR.
          </h1>
          <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
            Simple 30-day memberships across 5 sports with Chapa Sandbox checkout, instant gate verification, and role-based access enforced by Keycloak.
          </p>

          <div className="flex flex-wrap gap-3 pt-1">
            {isAuthenticated && session ? (
              <Link
                to={defaultHomeForRoles(session.roles)}
                className="rounded-xl bg-[#84CC16] px-5 py-2.5 text-sm font-bold text-[#0B1220] hover:bg-[#A3E635]"
              >
                Open My Portal
              </Link>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void login()}
                  className="rounded-xl bg-[#84CC16] px-5 py-2.5 text-sm font-bold text-[#0B1220] hover:bg-[#A3E635]"
                >
                  Sign In with Keycloak
                </button>
                <button
                  type="button"
                  onClick={() => void register()}
                  className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-[#0B1220] hover:bg-slate-100"
                >
                  Create Member Account
                </button>
              </>
            )}
            <a
              href={KEYCLOAK_URL}
              target="_blank"
              rel="noreferrer"
              className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800"
            >
              Keycloak Console
            </a>
          </div>
        </div>
      </section>

      <ul className="flex flex-wrap gap-2.5" aria-label="Supported sport activities">
        {ALL_SPORTS.map((code) => (
          <li
            key={code}
            className="rounded-full border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700"
          >
            {SPORT_LABELS[code]}
          </li>
        ))}
      </ul>

      <section aria-labelledby="plans-heading" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="plans-heading" className="text-xl font-bold text-[#0B1220]">
            Monthly Membership Plans
          </h2>
          <p className="text-xs font-medium text-slate-500">30-day period · Monthly only</p>
        </div>
        <div className="grid gap-5 md:grid-cols-3">
          {plans.map((plan) => {
            const featured = plan.code === 'STANDARD';
            return (
              <article
                key={plan.id}
                className={`flex flex-col justify-between rounded-2xl bg-white p-6 shadow-sm ${
                  featured ? 'border-2 border-[#1D4ED8]' : 'border border-slate-200'
                }`}
              >
                <div>
                  <h3 className="text-lg font-bold text-[#0B1220]">{plan.name} Monthly</h3>
                  <p className="mt-1 text-xs font-semibold text-[#1D4ED8]">
                    Up to {plan.activityLimit} sport {plan.activityLimit === 1 ? 'activity' : 'activities'}
                  </p>
                </div>
                <div className="mt-6">
                  <p className="text-2xl font-bold text-[#0B1220]">
                    {plan.monthlyPrice.toLocaleString()} {plan.currency}
                    <span className="text-xs font-normal text-slate-500"> / 30 days</span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Fixed sports for the active 30-day period.
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section
        aria-labelledby="demo-accounts-heading"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <h2 id="demo-accounts-heading" className="text-sm font-bold text-[#0B1220]">
          Seeded Local Demo Accounts (Keycloak Realm: <code>sporthub</code>)
        </h2>
        <div className="mt-3 grid gap-3 text-xs text-slate-700 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-[#F6F7FA] p-3.5">
            <p className="font-bold text-[#1D4ED8]">ADMIN</p>
            <p className="mt-1 font-mono text-[#0B1220]">admin@sporthub.local</p>
            <p className="text-slate-500">Password: <code>Admin123!</code></p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-[#F6F7FA] p-3.5">
            <p className="font-bold text-amber-700">RECEPTIONIST</p>
            <p className="mt-1 font-mono text-[#0B1220]">receptionist@sporthub.local</p>
            <p className="text-slate-500">Password: <code>Reception123!</code></p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-[#F6F7FA] p-3.5">
            <p className="font-bold text-emerald-700">MEMBER</p>
            <p className="mt-1 font-mono text-[#0B1220]">abebe.premium@sporthub.local</p>
            <p className="text-slate-500">Password: <code>Member123!</code></p>
          </div>
        </div>
      </section>

      <section aria-labelledby="health-heading" className="space-y-4">
        <h2 id="health-heading" className="text-xl font-bold text-[#0B1220]">
          Component Health Status
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {services.map((svc) => (
            <div
              key={svc.key}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-[#0B1220]">{svc.label}</p>
                  <p className="text-xs text-slate-500">{svc.owner}</p>
                </div>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                    svc.state === 'ok'
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                      : svc.state === 'down'
                        ? 'border-rose-300 bg-rose-50 text-rose-800'
                        : 'border-amber-300 bg-amber-50 text-amber-800'
                  }`}
                >
                  {svc.state === 'ok' ? 'HEALTHY' : svc.state === 'down' ? 'OFFLINE' : 'CHECKING'}
                </span>
              </div>
              <p className="mt-3 text-xs text-slate-500">internal port :{svc.port}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
