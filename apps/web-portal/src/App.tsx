import { useEffect, useState } from 'react';

interface ServiceStatus {
  key: string;
  label: string;
  owner: string;
  port: number;
  state: 'checking' | 'ok' | 'down';
}

const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ??
  'http://localhost:8080/api/v1';

const KEYCLOAK_URL =
  (import.meta.env.VITE_KEYCLOAK_URL as string | undefined) ??
  'http://localhost:8180';

const INITIAL_SERVICES: ServiceStatus[] = [
  { key: 'member', label: 'C1 · Member Registration & QR', owner: 'Mekdelawit Belay', port: 3001, state: 'checking' },
  { key: 'lifecycle', label: 'C2 · Membership Lifecycle', owner: 'Nueman Mohammednur', port: 3002, state: 'checking' },
  { key: 'billing', label: 'C3 · Plans & Billing', owner: 'Meskerem Fekede', port: 3003, state: 'checking' },
  { key: 'payment', label: 'C4 · Payment Adapter (Chapa)', owner: 'Lamrot Hiwote', port: 3004, state: 'checking' },
  { key: 'notification', label: 'C5 · Notification Management', owner: 'Mery Demissie', port: 3005, state: 'checking' },
  { key: 'report', label: 'C6 · Report Management', owner: 'Liben Gebremedhin', port: 3006, state: 'checking' },
];

const PLANS = [
  { name: 'Basic', limit: '1 sport activity', monthly: '1,000 ETB' },
  { name: 'Standard', limit: '3 sport activities', monthly: '2,000 ETB' },
  { name: 'Premium', limit: 'All 5 sport activities', monthly: '3,000 ETB' },
];

const SPORTS = ['Football', 'Basketball', 'Swimming', 'Gym', 'Tennis'];

export default function App() {
  const [services, setServices] = useState<ServiceStatus[]>(INITIAL_SERVICES);

  useEffect(() => {
    let active = true;
    INITIAL_SERVICES.forEach(async (svc) => {
      try {
        const res = await fetch(`${API_BASE}/health/${svc.key}`);
        if (!active) return;
        setServices((prev) =>
          prev.map((item) =>
            item.key === svc.key ? { ...item, state: res.ok ? 'ok' : 'down' } : item,
          ),
        );
      } catch {
        if (!active) return;
        setServices((prev) =>
          prev.map((item) =>
            item.key === svc.key ? { ...item, state: 'down' } : item,
          ),
        );
      }
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950/60">
      <header className="border-b border-white/10 px-6 py-4">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500 font-bold text-slate-950">
              SH
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight">SportHub</h1>
              <p className="text-xs text-slate-400">Multi-Sport Academy &amp; Club · SWEG5107</p>
            </div>
          </div>
          <div className="flex gap-3 text-sm">
            <a
              href={KEYCLOAK_URL}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-white/15 px-3 py-1.5 text-slate-200 hover:bg-white/10"
            >
              Keycloak
            </a>
            <a
              href="http://localhost:8025"
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-white/15 px-3 py-1.5 text-slate-200 hover:bg-white/10"
            >
              Mailpit
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-10 px-6 py-10">
        <section className="space-y-4">
          <span className="inline-block rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-300">
            Phase 1 · Infrastructure &amp; Auth Skeleton
          </span>
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            REST-only, 6-component Membership Platform
          </h2>
          <p className="max-w-2xl text-slate-300">
            Roles enforced by Keycloak RS256 JWTs:{' '}
            <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs">ADMIN</code>,{' '}
            <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs">RECEPTIONIST</code>, and{' '}
            <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs">MEMBER</code>.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            {SPORTS.map((sport) => (
              <span
                key={sport}
                className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-200"
              >
                {sport}
              </span>
            ))}
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          {PLANS.map((plan) => (
            <div key={plan.name} className="rounded-2xl border border-white/10 bg-white/5 p-5">
              <h3 className="text-lg font-semibold">{plan.name}</h3>
              <p className="mt-1 text-sm text-emerald-300">{plan.limit}</p>
              <p className="mt-4 text-2xl font-bold">
                {plan.monthly}
                <span className="text-xs font-normal text-slate-400"> / month (30 days)</span>
              </p>
            </div>
          ))}
        </section>

        <section className="space-y-4">
          <h3 className="text-xl font-semibold">Component Health Board</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {services.map((svc) => (
              <div
                key={svc.key}
                className="flex flex-col justify-between rounded-xl border border-white/10 bg-slate-900/70 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">{svc.label}</p>
                    <p className="text-xs text-slate-400">{svc.owner}</p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      svc.state === 'ok'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : svc.state === 'down'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-amber-500/20 text-amber-200'
                    }`}
                  >
                    {svc.state === 'ok'
                      ? 'HEALTHY'
                      : svc.state === 'down'
                        ? 'OFFLINE'
                        : 'CHECKING'}
                  </span>
                </div>
                <p className="mt-3 text-xs text-slate-500">internal port :{svc.port}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
