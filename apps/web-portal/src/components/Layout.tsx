import { Menu, LogOut } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { MAILPIT_URL } from '../config';

interface NavLinkItem {
  to: string;
  label: string;
}

function linksForRole(role: string | null): NavLinkItem[] {
  if (role === 'ADMIN') {
    return [
      { to: '/admin/applications', label: 'Applications' },
      { to: '/admin/members', label: 'Members' },
      { to: '/admin/plans', label: 'Plans' },
      { to: '/admin/exits', label: 'Exits' },
      { to: '/admin/activations', label: 'Activations' },
      { to: '/admin/reports', label: 'Reports & Staff' },
      { to: '/reception/verify', label: 'QR Verify' },
    ];
  }
  if (role === 'RECEPTIONIST') {
    return [
      { to: '/reception/members', label: 'Members' },
      { to: '/reception/register', label: 'Register' },
      { to: '/reception/verify', label: 'QR Verify' },
      { to: '/reception/payments', label: 'Payments' },
    ];
  }
  if (role === 'MEMBER') {
    return [
      { to: '/member', label: 'Home' },
      { to: '/member/plans', label: 'Plan & Sports' },
      { to: '/member/checkout', label: 'Checkout' },
      { to: '/member/qr', label: 'QR Card' },
      { to: '/member/payments', label: 'Payments' },
      { to: '/member/exit', label: 'Exit & Inbox' },
      { to: '/profile', label: 'Profile' },
    ];
  }
  return [{ to: '/', label: 'Overview' }];
}

export function Layout({ children }: { children: ReactNode }) {
  const { session, primaryRole, isAuthenticated, login, register, logout } = useAuth();
  const location = useLocation();
  const mobileMenuId = useId();
  const navLinks = linksForRole(primaryRole);

  const isCurrent = (to: string) => {
    if (to === '/' || to === '/member') {
      return location.pathname === to;
    }
    return location.pathname.startsWith(to);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F7FA] text-[#0B1220]">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="flex shrink-0 items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#84CC16] text-sm font-extrabold text-[#0B1220]">
              SH
            </div>
            <div className="hidden sm:block">
              <p className="text-sm font-semibold leading-tight text-[#0B1220]">SportHub</p>
              <p className="text-[11px] leading-tight text-slate-500">Multi-Sport Club</p>
            </div>
          </Link>

          <nav aria-label="Primary" className="flex items-center gap-2">
            <ul className="hidden items-center gap-1 lg:flex">
              {navLinks.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    aria-current={isCurrent(item.to) ? 'page' : undefined}
                    className="sh-nav-link rounded-lg border border-transparent px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-[#0B1220]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>

            <button
              type="button"
              {...({
                popovertarget: mobileMenuId,
                popovertargetaction: 'toggle',
              } as Record<string, string>)}
              aria-controls={mobileMenuId}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
              <span>Menu</span>
            </button>

            <ul
              id={mobileMenuId}
              {...({ popover: 'auto' } as Record<string, string>)}
              className="sh-mobile-menu space-y-1 lg:hidden"
            >
              {navLinks.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    aria-current={isCurrent(item.to) ? 'page' : undefined}
                    onClick={() => {
                      const el = document.getElementById(mobileMenuId) as
                        | (HTMLElement & { hidePopover?: () => void })
                        | null;
                      el?.hidePopover?.();
                    }}
                    className="sh-nav-link block rounded-lg border border-transparent px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {isAuthenticated && session ? (
              <>
                <div className="hidden text-right sm:block">
                  <p className="max-w-[160px] truncate text-xs font-semibold text-[#0B1220]">
                    {session.name}
                  </p>
                  <p className="text-[11px] font-semibold text-[#1D4ED8]">
                    {primaryRole ?? 'USER'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={logout}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void register()}
                  className="hidden rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-semibold text-[#0B1220] hover:bg-slate-100 sm:inline-flex"
                >
                  Register
                </button>
                <button
                  type="button"
                  onClick={() => void login()}
                  className="rounded-lg bg-[#1D4ED8] px-4 py-1.5 text-sm font-semibold text-white hover:bg-[#1E3A8A]"
                >
                  Sign In
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        {children}
      </main>

      <footer className="border-t border-slate-200 bg-white px-4 py-4 text-xs text-slate-500 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <span>SportHub · SWEG5107 · Monthly plans only (30 days) · REST-only</span>
          <a
            href={MAILPIT_URL}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-[#1D4ED8] hover:underline"
          >
            Open Mailpit Sandbox Emails
          </a>
        </div>
      </footer>
    </div>
  );
}
