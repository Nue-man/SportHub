import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../api/client';
import { sporthubApi } from '../api/sporthub';
import { useAuth } from '../auth/AuthContext';
import type {
  Member,
  Membership,
  MembershipApplication,
  MembershipPlan,
} from '../types';

export interface MemberContextState {
  loading: boolean;
  error: string | null;
  member: Member | null;
  missingProfile: boolean;
  membership: Membership | null;
  latestApplication: MembershipApplication | null;
  plans: MembershipPlan[];
  refresh: () => Promise<void>;
}

export function useMemberContext(): MemberContextState {
  const { getValidAccessToken, isAuthenticated } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [member, setMember] = useState<Member | null>(null);
  const [missingProfile, setMissingProfile] = useState(false);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [latestApplication, setLatestApplication] =
    useState<MembershipApplication | null>(null);
  const [plans, setPlans] = useState<MembershipPlan[]>([]);

  const refresh = useCallback(async () => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const token = await getValidAccessToken();
      if (!token) {
        setLoading(false);
        return;
      }

      const planList = await sporthubApi.getPlans().catch(() => []);
      setPlans(planList);

      let currentMember: Member;
      try {
        currentMember = await sporthubApi.getMe(token);
        setMember(currentMember);
        setMissingProfile(false);
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          setMember(null);
          setMembership(null);
          setLatestApplication(null);
          setMissingProfile(true);
          setLoading(false);
          return;
        }
        throw err;
      }

      const [mRes, appRes] = await Promise.allSettled([
        sporthubApi.listMemberships(token, { memberId: currentMember.id, limit: 5 }),
        sporthubApi.listApplications(token, { memberId: currentMember.id, limit: 5 }),
      ]);

      setMembership(
        mRes.status === 'fulfilled' && mRes.value.items.length > 0
          ? mRes.value.items[0]
          : null,
      );
      setLatestApplication(
        appRes.status === 'fulfilled' && appRes.value.items.length > 0
          ? appRes.value.items[0]
          : null,
      );
    } catch (err) {
      setError((err as Error).message || 'Failed to load member information.');
    } finally {
      setLoading(false);
    }
  }, [getValidAccessToken, isAuthenticated]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return {
    loading,
    error,
    member,
    missingProfile,
    membership,
    latestApplication,
    plans,
    refresh,
  };
}

export function isRenewalWindowOpen(membership: Membership | null): {
  allowed: boolean;
  reason: string;
} {
  if (!membership) {
    return { allowed: false, reason: 'Submit and activate a membership first.' };
  }
  if (!['ACTIVE', 'EXPIRED', 'SUSPENDED'].includes(membership.status)) {
    return {
      allowed: false,
      reason: `Renewal is not available while status is ${membership.status}.`,
    };
  }
  if (membership.status === 'EXPIRED' || !membership.expiryDate) {
    return {
      allowed: true,
      reason: 'Late renewal starts a new 30-day period from your payment date.',
    };
  }
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1_000;
  const expiryMs = new Date(membership.expiryDate).getTime();
  const opensAt = new Date(expiryMs - sevenDaysMs);
  if (Date.now() >= opensAt.getTime()) {
    return {
      allowed: true,
      reason:
        membership.status === 'SUSPENDED'
          ? 'Renewal extends your expiry date by +30 days, but Admin reactivation is still required.'
          : 'Early renewal extends your expiry date by +30 days.',
    };
  }
  return {
    allowed: false,
    reason: `Renewal opens 7 days before expiry (${opensAt.toISOString().slice(0, 10)}).`,
  };
}
