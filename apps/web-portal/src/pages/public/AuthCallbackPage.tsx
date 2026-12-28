import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { defaultHomeForRoles } from '../../auth/oidc';

export function AuthCallbackPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { completeCallback } = useAuth();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const oauthError = params.get('error_description') ?? params.get('error');
    if (oauthError) {
      setError(oauthError);
      return;
    }

    const code = params.get('code');
    if (!code) {
      setError('Missing authorization code from Keycloak callback.');
      return;
    }

    let cancelled = false;
    completeCallback(code, params.get('state'))
      .then(({ session, returnTo }) => {
        if (cancelled) return;
        const target = returnTo || defaultHomeForRoles(session.roles);
        navigate(target, { replace: true });
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });

    return () => {
      cancelled = true;
    };
  }, [params, completeCallback, navigate]);

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center">
      {error ? (
        <div className="space-y-4">
          <h1 className="text-lg font-bold text-rose-700">Sign-In Failed</h1>
          <p className="text-sm text-slate-600">{error}</p>
          <Link
            to="/"
            className="inline-block rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A]"
          >
            Back to Home
          </Link>
        </div>
      ) : (
        <div className="space-y-2" role="status" aria-live="polite">
          <h1 className="text-lg font-semibold text-[#0B1220]">Completing sign-in...</h1>
          <p className="text-sm text-slate-500">
            Exchanging PKCE authorization code with Keycloak.
          </p>
        </div>
      )}
    </div>
  );
}
