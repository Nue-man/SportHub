import { KEYCLOAK_CLIENT_ID, KEYCLOAK_REALM, KEYCLOAK_URL } from '../config';
import type { AppRole } from '../types';

const STORAGE_KEY = 'sporthub_oidc_session';
const PKCE_VERIFIER_KEY = 'sporthub_pkce_verifier';
const PKCE_STATE_KEY = 'sporthub_pkce_state';
const RETURN_TO_KEY = 'sporthub_return_to';

const ISSUER = `${KEYCLOAK_URL}/realms/${KEYCLOAK_REALM}`;
const AUTH_ENDPOINT = `${ISSUER}/protocol/openid-connect/auth`;
const TOKEN_ENDPOINT = `${ISSUER}/protocol/openid-connect/token`;
const LOGOUT_ENDPOINT = `${ISSUER}/protocol/openid-connect/logout`;
const REGISTER_ENDPOINT = `${ISSUER}/protocol/openid-connect/registrations`;

export interface OidcSession {
  accessToken: string;
  refreshToken: string | null;
  idToken: string | null;
  expiresAt: number; // epoch ms
  sub: string;
  email: string;
  name: string;
  roles: AppRole[];
}

interface JwtPayload {
  sub?: string;
  email?: string;
  preferred_username?: string;
  name?: string;
  given_name?: string;
  family_name?: string;
  exp?: number;
  realm_access?: { roles?: string[] };
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomVerifier(length = 48): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

async function createCodeChallenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(new Uint8Array(digest));
}

function decodeJwt(token: string): JwtPayload {
  const parts = token.split('.');
  if (parts.length < 2) return {};
  const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), '=');
  const json = atob(padded);
  return JSON.parse(json) as JwtPayload;
}

function extractRoles(payload: JwtPayload): AppRole[] {
  const raw = payload.realm_access?.roles ?? [];
  const allowed: AppRole[] = ['ADMIN', 'RECEPTIONIST', 'MEMBER'];
  return allowed.filter((r) => raw.includes(r));
}

function toSession(tokens: {
  access_token: string;
  refresh_token?: string;
  id_token?: string;
  expires_in?: number;
}): OidcSession {
  const payload = decodeJwt(tokens.access_token);
  const expiresAt = payload.exp
    ? payload.exp * 1000
    : Date.now() + (tokens.expires_in ?? 300) * 1000;
  const displayName =
    payload.name ||
    [payload.given_name, payload.family_name].filter(Boolean).join(' ') ||
    payload.preferred_username ||
    payload.email ||
    'User';

  return {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token ?? null,
    idToken: tokens.id_token ?? null,
    expiresAt,
    sub: payload.sub ?? '',
    email: payload.email ?? payload.preferred_username ?? '',
    name: displayName,
    roles: extractRoles(payload),
  };
}

export function loadStoredSession(): OidcSession | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as OidcSession;
  } catch {
    return null;
  }
}

export function saveSession(session: OidcSession | null): void {
  if (!session) {
    sessionStorage.removeItem(STORAGE_KEY);
    return;
  }
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

function redirectUri(): string {
  return `${window.location.origin}/auth/callback`;
}

export async function startLogin(returnTo?: string): Promise<void> {
  const verifier = randomVerifier();
  const state = randomVerifier(24);
  const challenge = await createCodeChallenge(verifier);

  sessionStorage.setItem(PKCE_VERIFIER_KEY, verifier);
  sessionStorage.setItem(PKCE_STATE_KEY, state);
  if (returnTo) {
    sessionStorage.setItem(RETURN_TO_KEY, returnTo);
  }

  const params = new URLSearchParams({
    client_id: KEYCLOAK_CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: 'openid profile email',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });

  window.location.assign(`${AUTH_ENDPOINT}?${params.toString()}`);
}

export async function startRegister(): Promise<void> {
  const verifier = randomVerifier();
  const state = randomVerifier(24);
  const challenge = await createCodeChallenge(verifier);

  sessionStorage.setItem(PKCE_VERIFIER_KEY, verifier);
  sessionStorage.setItem(PKCE_STATE_KEY, state);
  sessionStorage.setItem(RETURN_TO_KEY, '/profile');

  const params = new URLSearchParams({
    client_id: KEYCLOAK_CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: 'openid profile email',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });

  window.location.assign(`${REGISTER_ENDPOINT}?${params.toString()}`);
}

// Guard against React 19 StrictMode double-invoking the callback effect for the same code
const inflightExchanges = new Map<string, Promise<{ session: OidcSession; returnTo: string | null }>>();

export async function exchangeCode(
  code: string,
  state: string | null,
): Promise<{ session: OidcSession; returnTo: string | null }> {
  const existing = inflightExchanges.get(code);
  if (existing) return existing;

  const promise = (async () => {
    const expectedState = sessionStorage.getItem(PKCE_STATE_KEY);
    const verifier = sessionStorage.getItem(PKCE_VERIFIER_KEY);
    const returnTo = sessionStorage.getItem(RETURN_TO_KEY);

    if (!verifier) {
      throw new Error('Missing PKCE session verifier. Please sign in again.');
    }
    if (expectedState && state !== expectedState) {
      throw new Error('Invalid OAuth state parameter. Please sign in again.');
    }

    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: KEYCLOAK_CLIENT_ID,
      code,
      redirect_uri: redirectUri(),
      code_verifier: verifier,
    });

    const res = await fetch(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Sign-in token exchange failed (${res.status}): ${text}`);
    }

    const data = await res.json();
    const session = toSession(data);
    saveSession(session);
    sessionStorage.removeItem(PKCE_VERIFIER_KEY);
    sessionStorage.removeItem(PKCE_STATE_KEY);
    sessionStorage.removeItem(RETURN_TO_KEY);
    return { session, returnTo };
  })();

  inflightExchanges.set(code, promise);
  promise.finally(() => {
    setTimeout(() => inflightExchanges.delete(code), 5_000);
  });
  return promise;
}

export async function refreshSession(current: OidcSession): Promise<OidcSession | null> {
  if (!current.refreshToken) return null;
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: KEYCLOAK_CLIENT_ID,
    refresh_token: current.refreshToken,
  });

  try {
    const res = await fetch(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!res.ok) {
      saveSession(null);
      return null;
    }
    const data = await res.json();
    const updated = toSession(data);
    saveSession(updated);
    return updated;
  } catch {
    return null;
  }
}

export function performLogout(session: OidcSession | null): void {
  saveSession(null);
  const params = new URLSearchParams({
    post_logout_redirect_uri: window.location.origin,
    client_id: KEYCLOAK_CLIENT_ID,
  });
  if (session?.idToken) {
    params.set('id_token_hint', session.idToken);
  }
  window.location.assign(`${LOGOUT_ENDPOINT}?${params.toString()}`);
}

export function defaultHomeForRoles(roles: AppRole[]): string {
  if (roles.includes('ADMIN')) return '/admin/applications';
  if (roles.includes('RECEPTIONIST')) return '/reception/members';
  return '/member';
}
