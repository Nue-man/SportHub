export const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ??
  'http://localhost:8080/api/v1';

export const KEYCLOAK_URL =
  (import.meta.env.VITE_KEYCLOAK_URL as string | undefined)?.replace(/\/$/, '') ??
  'http://localhost:8180';

export const KEYCLOAK_REALM =
  (import.meta.env.VITE_KEYCLOAK_REALM as string | undefined) ?? 'sporthub';

export const KEYCLOAK_CLIENT_ID =
  (import.meta.env.VITE_KEYCLOAK_CLIENT_ID as string | undefined) ?? 'sporthub-web';

export const MAILPIT_URL = 'http://localhost:8025';
