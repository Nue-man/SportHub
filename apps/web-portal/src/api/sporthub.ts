import { apiDownload, apiFetch } from './client';
import type {
  ActivationDelivery,
  ActivationStatus,
  Activity,
  ExitRequest,
  Invoice,
  InvoicePurpose,
  Member,
  Membership,
  MembershipApplication,
  MembershipPeriod,
  MembershipPlan,
  NotificationItem,
  PaginatedResponse,
  Payment,
  QrDisplayResponse,
  QrVerifyResponse,
  ReportResult,
  ReportType,
  SportCode,
} from '../types';

function qs(params: Record<string, string | number | boolean | undefined>): string {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '') sp.set(k, String(v));
  });
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export const sporthubApi = {
  // Health
  healthCheck: (key: string) => apiFetch<{ status: string }>(`/health/${key}`),

  // C3 Public Catalog
  getActivities: () => apiFetch<Activity[]>('/activities'),
  getPlans: () => apiFetch<MembershipPlan[]>('/plans'),
  updatePlan: (token: string, id: string, body: { name?: string; monthlyPrice?: number; active?: boolean }) =>
    apiFetch<MembershipPlan>(`/plans/${id}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(body),
    }),

  // C1 Members & QR
  registerMember: (
    token: string,
    body: {
      fullName: string;
      email: string;
      phone?: string;
      emergencyContact?: string;
      address?: string;
      keycloakUserId?: string;
    },
  ) =>
    apiFetch<Member>('/members', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),
  getMe: (token: string) => apiFetch<Member>('/members/me', { token }),
  updateMe: (
    token: string,
    body: {
      fullName?: string;
      phone?: string;
      emergencyContact?: string;
      address?: string;
    },
  ) =>
    apiFetch<Member>('/members/me', {
      method: 'PATCH',
      token,
      body: JSON.stringify(body),
    }),
  listMembers: (token: string, params: { search?: string; limit?: number; offset?: number } = {}) =>
    apiFetch<PaginatedResponse<Member>>(`/members${qs(params)}`, { token }),
  getMyQr: (token: string) => apiFetch<QrDisplayResponse>('/members/me/qr', { token }),
  generateQr: (token: string, memberId: string) =>
    apiFetch<QrDisplayResponse>(`/members/${memberId}/qr/generate`, { method: 'POST', token }),
  regenerateQr: (token: string, memberId: string) =>
    apiFetch<QrDisplayResponse>(`/members/${memberId}/qr/regenerate`, { method: 'POST', token }),
  revokeQr: (token: string, memberId: string, reason: string) =>
    apiFetch<{ memberId: string; revoked: true; revokedAt: string; revokedBy: string }>(
      `/members/${memberId}/qr/revoke`,
      { method: 'POST', token, body: JSON.stringify({ reason }) },
    ),
  verifyQr: (token: string, qrToken: string, activityCode: SportCode) =>
    apiFetch<QrVerifyResponse>('/members/qr/verify', {
      method: 'POST',
      token,
      body: JSON.stringify({ token: qrToken, activityCode }),
    }),

  // C2 Lifecycle
  submitApplication: (
    token: string,
    body: { memberId: string; planId: string; selectedActivities: SportCode[] },
  ) =>
    apiFetch<{ application: MembershipApplication; membership: Membership }>('/applications', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),
  listApplications: (
    token: string,
    params: { status?: string; memberId?: string; limit?: number; offset?: number } = {},
  ) =>
    apiFetch<PaginatedResponse<MembershipApplication>>(`/applications${qs(params)}`, { token }),
  approveApplication: (token: string, id: string) =>
    apiFetch<{ application: MembershipApplication; membership: Membership }>(
      `/applications/${id}/approve`,
      { method: 'POST', token },
    ),
  rejectApplication: (token: string, id: string, reason: string) =>
    apiFetch<{ application: MembershipApplication; membership: Membership }>(
      `/applications/${id}/reject`,
      { method: 'POST', token, body: JSON.stringify({ reason }) },
    ),
  listMemberships: (
    token: string,
    params: { status?: string; memberId?: string; limit?: number; offset?: number } = {},
  ) => apiFetch<PaginatedResponse<Membership>>(`/memberships${qs(params)}`, { token }),
  getMembershipPeriods: (token: string, membershipId: string) =>
    apiFetch<{ membershipId: string; items: MembershipPeriod[] }>(
      `/memberships/${membershipId}/periods`,
      { token },
    ),
  suspendMembership: (token: string, id: string, reason: string) =>
    apiFetch<Membership>(`/memberships/${id}/suspend`, {
      method: 'POST',
      token,
      body: JSON.stringify({ reason }),
    }),
  reactivateMembership: (token: string, id: string) =>
    apiFetch<Membership>(`/memberships/${id}/reactivate`, { method: 'POST', token }),
  terminateMembership: (token: string, id: string, reason: string) =>
    apiFetch<Membership & { forfeitureNote?: string }>(`/memberships/${id}/terminate`, {
      method: 'POST',
      token,
      body: JSON.stringify({ reason }),
    }),
  submitExitRequest: (token: string, membershipId: string, reason: string) =>
    apiFetch<ExitRequest>('/exit-requests', {
      method: 'POST',
      token,
      body: JSON.stringify({ membershipId, reason }),
    }),
  listExitRequests: (
    token: string,
    params: { status?: string; membershipId?: string; limit?: number; offset?: number } = {},
  ) => apiFetch<PaginatedResponse<ExitRequest>>(`/exit-requests${qs(params)}`, { token }),
  decideExitRequest: (token: string, id: string, decision: 'APPROVE' | 'REJECT') =>
    apiFetch<{ exitRequest: ExitRequest; membership: Membership; forfeitureNote?: string }>(
      `/exit-requests/${id}/decision`,
      { method: 'POST', token, body: JSON.stringify({ decision }) },
    ),
  runReminders: (token: string) =>
    apiFetch<{ sent: number; skippedDuplicates: number }>('/admin/reminders/run', {
      method: 'POST',
      token,
    }),

  // C3 Invoices
  createInvoice: (
    token: string,
    body: {
      memberId: string;
      membershipId: string;
      planId: string;
      purpose: InvoicePurpose;
      selectedActivities: SportCode[];
    },
  ) =>
    apiFetch<Invoice>('/invoices', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),
  listInvoices: (
    token: string,
    params: { memberId?: string; membershipId?: string; status?: string; purpose?: string; limit?: number } = {},
  ) => apiFetch<PaginatedResponse<Invoice>>(`/invoices${qs(params)}`, { token }),

  // C4 Payments & Activations
  initializePayment: (
    token: string,
    body: { invoiceId: string; email: string; firstName?: string; lastName?: string },
    idempotencyKey: string,
  ) =>
    apiFetch<Payment>('/payments/initialize', {
      method: 'POST',
      token,
      idempotencyKey,
      body: JSON.stringify(body),
    }),
  getPayment: (token: string, id: string) => apiFetch<Payment>(`/payments/${id}`, { token }),
  getPaymentByTxRef: (token: string, txRef: string) =>
    apiFetch<Payment>(`/payments/tx/${encodeURIComponent(txRef)}`, { token }),
  verifyPayment: (token: string, id: string) =>
    apiFetch<Payment>(`/payments/${id}/verify`, { method: 'POST', token }),
  listPaymentHistory: (token: string, params: { memberId?: string; limit?: number } = {}) =>
    apiFetch<PaginatedResponse<Payment>>(`/payments/history${qs(params)}`, { token }),
  listActivations: (
    token: string,
    params: { status?: ActivationStatus; limit?: number } = {},
  ) => apiFetch<PaginatedResponse<ActivationDelivery>>(`/admin/activations${qs(params)}`, { token }),
  retryActivation: (token: string, id: string) =>
    apiFetch<ActivationDelivery>(`/admin/activations/${id}/retry`, { method: 'POST', token }),

  // C5 Notifications
  getMyNotifications: (token: string, unreadOnly = false) =>
    apiFetch<PaginatedResponse<NotificationItem>>(
      `/notifications/me${qs({ unreadOnly, limit: 50 })}`,
      { token },
    ),
  markNotificationRead: (token: string, id: string) =>
    apiFetch<NotificationItem>(`/notifications/${id}/read`, { method: 'PATCH', token }),

  // C6 Reports (ADMIN only)
  getReport: (
    token: string,
    type: ReportType,
    filters: { status?: string; planCode?: string; from?: string; to?: string } = {},
  ) => apiFetch<ReportResult>(`/reports/${type}${qs(filters)}`, { token }),
  refreshReports: (token: string) =>
    apiFetch<{ refreshedAt: string }>('/admin/reports/refresh', { method: 'POST', token }),
  exportReport: (
    token: string,
    type: ReportType,
    format: 'pdf' | 'xlsx',
    filters: { status?: string; planCode?: string; from?: string; to?: string } = {},
  ) => apiDownload(`/reports/export${qs({ type, format, ...filters })}`, token),
};
