import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Search, UserPlus } from 'lucide-react';
import { sporthubApi } from '../../api/sporthub';
import { useAuth } from '../../auth/AuthContext';
import { ResponsiveTable } from '../../components/ResponsiveTable';
import { StatusBadge } from '../../components/StatusBadge';
import { Toast } from '../../components/Toast';
import { SPORT_LABELS, type Member, type Membership } from '../../types';

export function ReceptionistMembersPage() {
  const { getValidAccessToken } = useAuth();
  const [query, setQuery] = useState('');
  const [members, setMembers] = useState<Member[]>([]);
  const [membershipsByMember, setMembershipsByMember] = useState<Record<string, Membership>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (searchText: string) => {
      setLoading(true);
      setError(null);
      try {
        const token = await getValidAccessToken();
        if (!token) return;
        const [memRes, msRes] = await Promise.all([
          sporthubApi.listMembers(token, { search: searchText.trim() || undefined, limit: 50 }),
          sporthubApi.listMemberships(token, { limit: 100 }),
        ]);
        setMembers(memRes.items);
        const map: Record<string, Membership> = {};
        msRes.items.forEach((m) => {
          map[m.memberId] = m;
        });
        setMembershipsByMember(map);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [getValidAccessToken],
  );

  useEffect(() => {
    void load('');
  }, [load]);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    void load(query);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1220]">Member Lookup</h1>
          <p className="mt-1 text-sm text-slate-500">
            Front-desk directory (read-only status). Approvals, suspension, and termination require ADMIN.
          </p>
        </div>
        <Link
          to="/reception/register"
          className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A]"
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          <span>Assisted Registration</span>
        </Link>
      </div>

      <search>
        <form onSubmit={handleSearch} className="flex flex-wrap gap-2">
          <label htmlFor="member-search" className="sr-only">
            Search members by name, email, or member number
          </label>
          <input
            id="member-search"
            name="search"
            type="search"
            placeholder="Search by name, email, or member #..."
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="min-w-[260px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0B1220]"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-[#0B1220] hover:bg-slate-100"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>Search</span>
          </button>
        </form>
      </search>

      {error && <Toast banner={{ kind: 'error', text: error }} />}

      {loading ? (
        <p className="text-sm text-slate-500">Loading members...</p>
      ) : (
        <ResponsiveTable
          caption="Receptionist member lookup"
          rows={members}
          rowKey={(m) => m.id}
          emptyMessage="No matching members found."
          columns={[
            {
              key: 'memberNumber',
              header: 'Member #',
              isRowHeader: true,
              render: (m) => <span className="font-mono text-xs">{m.memberNumber}</span>,
            },
            {
              key: 'name',
              header: 'Name',
              render: (m) => m.profile?.fullName ?? '—',
            },
            {
              key: 'email',
              header: 'Email',
              render: (m) => m.email,
            },
            {
              key: 'status',
              header: 'Status',
              render: (m) => {
                const ms = membershipsByMember[m.id];
                return ms ? (
                  <StatusBadge status={ms.status} />
                ) : (
                  <span className="text-xs text-slate-500">NO APPLICATION</span>
                );
              },
            },
            {
              key: 'expiry',
              header: 'Expiry Date',
              render: (m) => {
                const exp = membershipsByMember[m.id]?.expiryDate;
                return exp ? new Date(exp).toLocaleDateString() : '—';
              },
            },
            {
              key: 'sports',
              header: 'Selected Sports',
              render: (m) => {
                const sports = membershipsByMember[m.id]?.selectedActivities ?? [];
                return sports.length > 0
                  ? sports.map((s) => SPORT_LABELS[s] ?? s).join(', ')
                  : '—';
              },
            },
          ]}
        />
      )}
    </div>
  );
}
