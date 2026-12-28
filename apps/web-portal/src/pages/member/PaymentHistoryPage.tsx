import { useEffect, useState } from 'react';
import { sporthubApi } from '../../api/sporthub';
import { useAuth } from '../../auth/AuthContext';
import { ResponsiveTable } from '../../components/ResponsiveTable';
import { StatusBadge } from '../../components/StatusBadge';
import { Toast } from '../../components/Toast';
import { useMemberContext } from '../../hooks/useMemberContext';
import type { Invoice, Payment } from '../../types';

export function PaymentHistoryPage() {
  const { getValidAccessToken } = useAuth();
  const { loading, member, missingProfile } = useMemberContext();

  const [payments, setPayments] = useState<Payment[]>([]);
  const [invoices, setInvoices] = useState<Record<string, Invoice>>({});
  const [error, setError] = useState<string | null>(null);
  const [fetching, setFetching] = useState(true);

  useEffect(() => {
    if (loading || !member) return;
    let active = true;
    (async () => {
      setFetching(true);
      try {
        const token = await getValidAccessToken();
        if (!token) return;
        const [payRes, invRes] = await Promise.all([
          sporthubApi.listPaymentHistory(token, { memberId: member.id, limit: 50 }),
          sporthubApi.listInvoices(token, { memberId: member.id, limit: 50 }),
        ]);
        if (!active) return;
        setPayments(payRes.items);
        const map: Record<string, Invoice> = {};
        invRes.items.forEach((inv) => {
          map[inv.id] = inv;
        });
        setInvoices(map);
      } catch (err) {
        if (active) setError((err as Error).message);
      } finally {
        if (active) setFetching(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loading, member, getValidAccessToken]);

  if (loading || fetching) {
    return <p className="text-sm text-slate-500">Loading payment history...</p>;
  }
  if (missingProfile) {
    return <p className="text-sm text-slate-600">Complete your member profile first.</p>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1220]">Payment History</h1>
        <p className="mt-1 text-sm text-slate-500">
          Chapa Sandbox transactions and their separate Lifecycle activation status.
        </p>
      </div>

      {error && <Toast banner={{ kind: 'error', text: error }} />}

      <ResponsiveTable
        caption="Member payment history"
        rows={payments}
        rowKey={(p) => p.id}
        emptyMessage="No payments recorded yet."
        columns={[
          {
            key: 'txRef',
            header: 'Reference',
            isRowHeader: true,
            render: (p) => <span className="font-mono text-xs">{p.txRef}</span>,
          },
          {
            key: 'date',
            header: 'Date',
            render: (p) => new Date(p.createdAt).toLocaleDateString(),
          },
          {
            key: 'purpose',
            header: 'Purpose',
            render: (p) => invoices[p.invoiceId]?.purpose ?? '—',
          },
          {
            key: 'plan',
            header: 'Plan',
            render: (p) => invoices[p.invoiceId]?.planCode ?? '—',
          },
          {
            key: 'amount',
            header: 'Amount',
            render: (p) => `${p.amount.toLocaleString()} ${p.currency}`,
          },
          {
            key: 'status',
            header: 'Payment Status',
            render: (p) => <StatusBadge status={p.status} />,
          },
          {
            key: 'activation',
            header: 'Activation Status',
            render: (p) =>
              p.activationDelivery ? (
                <StatusBadge status={p.activationDelivery.activationStatus} />
              ) : (
                <span className="text-xs text-slate-500">—</span>
              ),
          },
        ]}
      />
    </div>
  );
}
