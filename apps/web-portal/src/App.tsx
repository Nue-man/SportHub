import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import { Layout } from './components/Layout';
import { AdminMembersPage } from './pages/admin/AdminMembersPage';
import { ApplicationsQueuePage } from './pages/admin/ApplicationsQueuePage';
import { ExitRequestsQueuePage } from './pages/admin/ExitRequestsQueuePage';
import { FailedActivationsPage } from './pages/admin/FailedActivationsPage';
import { PlansEditorPage } from './pages/admin/PlansEditorPage';
import { ReportsStaffPage } from './pages/admin/ReportsStaffPage';
import { CheckoutPage } from './pages/member/CheckoutPage';
import { ExitNotificationsPage } from './pages/member/ExitNotificationsPage';
import { MemberHomePage } from './pages/member/MemberHomePage';
import { PaymentHistoryPage } from './pages/member/PaymentHistoryPage';
import { PlanSelectPage } from './pages/member/PlanSelectPage';
import { QrCardPage } from './pages/member/QrCardPage';
import { AuthCallbackPage } from './pages/public/AuthCallbackPage';
import { LandingPage } from './pages/public/LandingPage';
import { ProfileSetupPage } from './pages/public/ProfileSetupPage';
import { AssistedRegisterPage } from './pages/receptionist/AssistedRegisterPage';
import { QrVerifyPage } from './pages/receptionist/QrVerifyPage';
import { ReceptionistMembersPage } from './pages/receptionist/ReceptionistMembersPage';
import { ReceptionistPaymentPage } from './pages/receptionist/ReceptionistPaymentPage';
import type { AppRole } from './types';

function ProtectedRoute({
  roles,
  children,
}: {
  roles: AppRole[];
  children: ReactNode;
}) {
  const { isAuthenticated, hasRole, login } = useAuth();

  if (!isAuthenticated) {
    return (
      <div className="mx-auto max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-center">
        <h1 className="text-lg font-bold text-[#0B1220]">Sign-In Required</h1>
        <p className="text-sm text-slate-600">
          Sign in with your Keycloak account to access this page.
        </p>
        <button
          type="button"
          onClick={() => void login(window.location.pathname + window.location.search)}
          className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A]"
        >
          Sign In
        </button>
      </div>
    );
  }

  if (!hasRole(...roles)) {
    return (
      <div className="mx-auto max-w-md space-y-2 rounded-2xl border border-rose-300 bg-rose-50 p-6 text-center">
        <h1 className="text-lg font-bold text-rose-900">Access Denied</h1>
        <p className="text-sm text-rose-800">
          Your role does not have permission to view this page. Backend APIs also enforce this restriction.
        </p>
      </div>
    );
  }

  return <>{children}</>;
}

export default function App() {
  return (
    <Layout>
      <Routes>
        {/* Public */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/auth/callback" element={<AuthCallbackPage />} />
        <Route
          path="/payments/return"
          element={
            <ProtectedRoute roles={['MEMBER', 'RECEPTIONIST', 'ADMIN']}>
              <CheckoutPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute roles={['MEMBER', 'RECEPTIONIST', 'ADMIN']}>
              <ProfileSetupPage />
            </ProtectedRoute>
          }
        />

        {/* MEMBER */}
        <Route
          path="/member"
          element={
            <ProtectedRoute roles={['MEMBER']}>
              <MemberHomePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/member/plans"
          element={
            <ProtectedRoute roles={['MEMBER']}>
              <PlanSelectPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/member/checkout"
          element={
            <ProtectedRoute roles={['MEMBER']}>
              <CheckoutPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/member/qr"
          element={
            <ProtectedRoute roles={['MEMBER']}>
              <QrCardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/member/payments"
          element={
            <ProtectedRoute roles={['MEMBER']}>
              <PaymentHistoryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/member/exit"
          element={
            <ProtectedRoute roles={['MEMBER']}>
              <ExitNotificationsPage />
            </ProtectedRoute>
          }
        />

        {/* RECEPTIONIST (and ADMIN for QR verify) */}
        <Route
          path="/reception/members"
          element={
            <ProtectedRoute roles={['RECEPTIONIST', 'ADMIN']}>
              <ReceptionistMembersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/reception/register"
          element={
            <ProtectedRoute roles={['RECEPTIONIST', 'ADMIN']}>
              <AssistedRegisterPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/reception/verify"
          element={
            <ProtectedRoute roles={['RECEPTIONIST', 'ADMIN']}>
              <QrVerifyPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/reception/payments"
          element={
            <ProtectedRoute roles={['RECEPTIONIST', 'ADMIN']}>
              <ReceptionistPaymentPage />
            </ProtectedRoute>
          }
        />

        {/* ADMIN */}
        <Route
          path="/admin/applications"
          element={
            <ProtectedRoute roles={['ADMIN']}>
              <ApplicationsQueuePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/members"
          element={
            <ProtectedRoute roles={['ADMIN']}>
              <AdminMembersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/plans"
          element={
            <ProtectedRoute roles={['ADMIN']}>
              <PlansEditorPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/exits"
          element={
            <ProtectedRoute roles={['ADMIN']}>
              <ExitRequestsQueuePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/activations"
          element={
            <ProtectedRoute roles={['ADMIN']}>
              <FailedActivationsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/reports"
          element={
            <ProtectedRoute roles={['ADMIN']}>
              <ReportsStaffPage />
            </ProtectedRoute>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}
