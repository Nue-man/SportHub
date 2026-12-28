import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { sporthubApi } from '../../api/sporthub';
import { useAuth } from '../../auth/AuthContext';
import { Toast, type BannerMessage } from '../../components/Toast';
import type { Member } from '../../types';

export function ProfileSetupPage() {
  const { session, getValidAccessToken, primaryRole } = useAuth();
  const navigate = useNavigate();

  const [existing, setExisting] = useState<Member | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<BannerMessage | null>(null);

  const [fullName, setFullName] = useState(session?.name ?? '');
  const [email, setEmail] = useState(session?.email ?? '');
  const [phone, setPhone] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [address, setAddress] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await getValidAccessToken();
        if (!token) return;
        const me = await sporthubApi.getMe(token);
        if (!active) return;
        setExisting(me);
        setFullName(me.profile?.fullName ?? session?.name ?? '');
        setEmail(me.email);
        setPhone(me.profile?.phone ?? '');
        setEmergencyContact(me.profile?.emergencyContact ?? '');
        setAddress(me.profile?.address ?? '');
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          // New account — ready to complete profile
        } else if (active) {
          setBanner({ kind: 'error', text: (err as Error).message });
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [getValidAccessToken, session?.name]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    try {
      const token = await getValidAccessToken();
      if (!token) throw new Error('Please sign in again.');

      if (existing) {
        const updated = await sporthubApi.updateMe(token, {
          fullName: fullName.trim(),
          phone: phone.trim() || undefined,
          emergencyContact: emergencyContact.trim() || undefined,
          address: address.trim() || undefined,
        });
        setExisting(updated);
        setBanner({ kind: 'success', text: 'Profile updated successfully.' });
      } else {
        const created = await sporthubApi.registerMember(token, {
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          emergencyContact: emergencyContact.trim() || undefined,
          address: address.trim() || undefined,
        });
        setExisting(created);
        setBanner({
          kind: 'success',
          text: `Member profile created (${created.memberNumber}). Next, choose your monthly plan and sports!`,
        });
        if (primaryRole === 'MEMBER') {
          setTimeout(() => navigate('/member/plans'), 900);
        }
      }
    } catch (err) {
      setBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <p className="text-sm text-slate-500">Loading profile...</p>;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1220]">
          {existing ? 'My Member Profile' : 'Complete Your Member Profile'}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {existing
            ? `Member Number: ${existing.memberNumber}`
            : 'Finish setting up your SportHub profile before selecting a monthly plan.'}
        </p>
      </div>

      <Toast banner={banner} onDismiss={() => setBanner(null)} />

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white shadow-sm p-6"
      >
        <div className="flex flex-col gap-1.5">
          <label htmlFor="profile-name" className="text-sm font-medium text-slate-800">
            Full name <span aria-hidden="true" className="text-rose-600">*</span>
          </label>
          <input
            id="profile-name"
            name="fullName"
            type="text"
            required
            maxLength={120}
            autoComplete="name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-[#0B1220]"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="profile-email" className="text-sm font-medium text-slate-800">
            Email <span aria-hidden="true" className="text-rose-600">*</span>
          </label>
          <input
            id="profile-email"
            name="email"
            type="email"
            required
            readOnly={Boolean(existing)}
            autoComplete="email"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-[#0B1220] read-only:opacity-70"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="profile-phone" className="text-sm font-medium text-slate-800">
            Phone number
          </label>
          <input
            id="profile-phone"
            name="phone"
            type="tel"
            maxLength={32}
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-[#0B1220]"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="profile-emergency" className="text-sm font-medium text-slate-800">
            Emergency contact
          </label>
          <input
            id="profile-emergency"
            name="emergencyContact"
            type="text"
            maxLength={160}
            value={emergencyContact}
            onChange={(e) => setEmergencyContact(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-[#0B1220]"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="profile-address" className="text-sm font-medium text-slate-800">
            Address
          </label>
          <textarea
            id="profile-address"
            name="address"
            rows={2}
            maxLength={240}
            autoComplete="street-address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-[#0B1220]"
          />
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-60"
          >
            {saving ? 'Saving...' : existing ? 'Save Profile Changes' : 'Create Member Profile'}
          </button>
        </div>
      </form>
    </div>
  );
}
