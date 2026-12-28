export type AppRole = 'ADMIN' | 'RECEPTIONIST' | 'MEMBER';

export type SportCode = 'FOOTBALL' | 'BASKETBALL' | 'SWIMMING' | 'GYM' | 'TENNIS';

export type MembershipStatus =
  | 'PENDING_APPROVAL'
  | 'REJECTED'
  | 'AWAITING_PAYMENT'
  | 'ACTIVE'
  | 'EXPIRED'
  | 'SUSPENDED'
  | 'TERMINATED';

export type ExitRequestStatus = 'EXIT_PENDING' | 'EXIT_APPROVED' | 'EXIT_REJECTED';

export type QrVerificationOutcome =
  | 'VALID'
  | 'NOT_ACTIVE'
  | 'INVALID'
  | 'EXPIRED'
  | 'SUSPENDED'
  | 'TERMINATED'
  | 'ACTIVITY_NOT_ALLOWED';

export type PaymentStatus = 'PENDING' | 'SUCCESS' | 'FAILED';

export type ActivationStatus =
  | 'PENDING'
  | 'RETRYING'
  | 'DELIVERED'
  | 'FAILED_NEEDS_RETRY';

export type InvoicePurpose = 'INITIAL' | 'RENEWAL';
export type InvoiceStatus = 'PENDING' | 'PAID' | 'CANCELLED';

export interface MemberProfile {
  fullName: string;
  phone: string | null;
  emergencyContact: string | null;
  address: string | null;
  updatedAt: string;
}

export interface Member {
  id: string;
  keycloakUserId: string;
  memberNumber: string;
  email: string;
  createdAt: string;
  profile: MemberProfile | null;
}

export interface Activity {
  id: string;
  code: SportCode;
  name: string;
  active: boolean;
}

export interface MembershipPlan {
  id: string;
  code: string;
  name: string;
  activityLimit: number;
  monthlyPrice: number;
  currency: string;
  active: boolean;
  durationDays: number;
  allowedActivities: SportCode[];
  updatedAt?: string;
}

export interface MembershipPeriod {
  id: string;
  membershipId: string;
  planId: string;
  periodType: InvoicePurpose;
  selectedActivities: SportCode[];
  startDate: string;
  expiryDate: string;
  sourcePaymentId: string;
  createdAt: string;
}

export interface Membership {
  id: string;
  memberId: string;
  status: MembershipStatus;
  currentPeriodId: string | null;
  currentPeriod?: MembershipPeriod | null;
  expiryDate: string | null;
  planId?: string | null;
  selectedActivities?: SportCode[];
  approvedBy: string | null;
  approvedAt: string | null;
  suspendedBy: string | null;
  suspendedAt: string | null;
  suspensionReason: string | null;
  terminatedBy: string | null;
  terminatedAt: string | null;
  terminationReason: string | null;
  createdAt: string;
}

export interface MembershipApplication {
  id: string;
  memberId: string;
  planId: string;
  selectedActivities: SportCode[];
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
  rejectionReason: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  createdAt: string;
}

export interface ExitRequest {
  id: string;
  membershipId: string;
  status: ExitRequestStatus;
  reason: string;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
  forfeitureNote?: string;
}

export interface Invoice {
  id: string;
  memberId: string;
  membershipId: string;
  planId: string;
  planCode?: string;
  purpose: InvoicePurpose;
  selectedActivities: SportCode[];
  amount: number;
  currency: string;
  status: InvoiceStatus;
  linkedPaymentId: string | null;
  linkedPeriodId: string | null;
  createdAt: string;
  paidAt: string | null;
}

export interface ActivationDeliverySummary {
  id: string;
  activationStatus: ActivationStatus;
  attemptCount: number;
  maxAttempts: number;
  nextRetryAt: string;
  lastAttemptAt: string | null;
  lastError: string | null;
}

export interface ActivationDelivery extends ActivationDeliverySummary {
  paymentId: string;
  membershipId: string;
  invoiceId: string;
  idempotencyKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface Payment {
  id: string;
  txRef: string;
  memberId: string;
  membershipId: string;
  invoiceId: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  chapaRef: string | null;
  checkoutUrl: string | null;
  verifiedAt: string | null;
  createdAt: string;
  activationDelivery: ActivationDeliverySummary | null;
}

export interface QrDisplayResponse {
  token: string;
  memberNumber: string;
  issuedAt: string;
}

export interface QrVerifyResponse {
  outcome: QrVerificationOutcome;
  memberId: string | null;
  memberNumber?: string | null;
  fullName?: string | null;
  activityCode: SportCode;
}

export interface NotificationItem {
  id: string;
  recipientUserId: string;
  eventType: string;
  subject: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export type ReportType =
  | 'memberships'
  | 'plans'
  | 'payments'
  | 'renewals'
  | 'registrations';

export interface ReportResult {
  reportType: ReportType;
  syncedAt: string;
  isStale: boolean;
  total?: number;
  totalRevenue?: number;
  currency?: string;
  paidCount?: number;
  pendingCount?: number;
  byStatus?: Record<string, number>;
  byActivity?: Record<string, number>;
  items: Array<Record<string, unknown>>;
}

export const SPORT_LABELS: Record<SportCode, string> = {
  FOOTBALL: 'Football',
  BASKETBALL: 'Basketball',
  SWIMMING: 'Swimming',
  GYM: 'Gym',
  TENNIS: 'Tennis',
};

export const ALL_SPORTS: SportCode[] = [
  'FOOTBALL',
  'BASKETBALL',
  'SWIMMING',
  'GYM',
  'TENNIS',
];

export const FORFEITURE_NOTICE =
  'Remaining paid membership time is forfeited unless refunded manually by an Admin.';
