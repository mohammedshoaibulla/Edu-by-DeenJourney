import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Lock,
  Plus,
  Receipt,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { StatusBadge } from './StatusBadge';
import type { InstituteFeeAdmin } from '../../types';

export const InstituteFeeAdminsPanel: React.FC = () => {
  const [feeAdmins, setFeeAdmins] = useState<InstituteFeeAdmin[]>([]);
  const [maxAllowed, setMaxAllowed] = useState(5);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const loadFeeAdmins = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{
        feeAdmins: InstituteFeeAdmin[];
        maxAllowed: number;
      }>('/api/governance/fee-admins');
      setFeeAdmins(res.feeAdmins || []);
      setMaxAllowed(res.maxAllowed || 5);
    } catch (err: any) {
      setError(err?.message || 'Unable to load Institute Fee Admins.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFeeAdmins();
  }, []);

  const remaining = Math.max(0, maxAllowed - feeAdmins.length);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      await apiFetch('/api/governance/fee-admins', {
        method: 'POST',
        body: JSON.stringify({ name, email, password }),
      });
      setName('');
      setEmail('');
      setPassword('');
      setNotice('Fee Admin created. They can sign in via the Institute → Fee Admin portal to collect fees only.');
      loadFeeAdmins();
    } catch (err: any) {
      setError(err?.message || 'Unable to create Fee Admin.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (admin: InstituteFeeAdmin) => {
    setError('');
    setNotice('');
    const nextStatus = admin.status === 'active' ? 'suspended' : 'active';
    try {
      await apiFetch(`/api/governance/fee-admins/${admin.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setNotice(`${admin.name} is now ${nextStatus}.`);
      loadFeeAdmins();
    } catch (err: any) {
      setError(err?.message || 'Unable to update Fee Admin status.');
    }
  };

  const handleDelete = async (admin: InstituteFeeAdmin) => {
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/governance/fee-admins/${admin.id}`, {
        method: 'DELETE',
      });
      setNotice(`${admin.name} removed. 1 Fee Admin slot freed.`);
      loadFeeAdmins();
    } catch (err: any) {
      setError(err?.message || 'Unable to remove Fee Admin.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Institute Fee Admins (Fee Collection Only)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Appoint up to {maxAllowed} sub-admins who can <strong>only collect fees, create fee invoices, and print receipts</strong> for your institution. They have zero access to classrooms, teachers, approvals, or settings.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-right dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium text-slate-500">Assigned Slots</div>
          <div className="font-mono text-base font-bold text-slate-900 dark:text-white">
            {feeAdmins.length} / {maxAllowed}
          </div>
        </div>
      </div>

      {/* Slot Progress Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
            <Lock className="h-3.5 w-3.5 text-blue-600" />
            Strict Permission Scope: Fees & Receipts Only
          </span>
          <span className="font-medium text-slate-500">
            {remaining === 0 ? 'Maximum limit reached (5/5)' : `${remaining} slot(s) remaining`}
          </span>
        </div>
        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className={`h-full rounded-full transition-all ${
              remaining === 0 ? 'bg-amber-500' : 'bg-blue-600'
            }`}
            style={{ width: `${Math.min(100, (feeAdmins.length / maxAllowed) * 100)}%` }}
          />
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Create Fee Admin Form */}
      <form
        onSubmit={handleCreate}
        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Add New Fee Collector Admin
          </h3>
          <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300">
            <Receipt className="h-3 w-3" /> Fees Only
          </span>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Full Name (e.g. Accounts Officer)"
            required
            disabled={remaining === 0}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800"
          />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Login Email"
            required
            disabled={remaining === 0}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password (min 6 chars)"
            minLength={6}
            required
            disabled={remaining === 0}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800"
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-slate-500">
            Fee Admins log in on the <strong>Institute Portal → Fee Admin</strong> tab using these credentials.
          </p>
          <button
            type="submit"
            disabled={submitting || remaining === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            {submitting ? 'Creating...' : remaining === 0 ? 'Limit Reached (5/5)' : 'Create Fee Admin'}
          </button>
        </div>
      </form>

      {/* Existing Fee Admins List */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          Appointed Fee Admins ({feeAdmins.length})
        </h3>
        {loading ? (
          <p className="mt-3 text-xs text-slate-500">Loading Fee Admins...</p>
        ) : feeAdmins.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            No Fee Admins appointed yet. You can create up to 5 Fee Collector Admins above.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {feeAdmins.map((admin) => (
              <div
                key={admin.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {admin.name}
                    </p>
                    <StatusBadge
                      status={admin.status === 'active' ? 'approved' : 'suspended'}
                      label={admin.status === 'active' ? 'Active · Fees Only' : 'Suspended'}
                      tooltip={
                        admin.status === 'active'
                          ? 'Active Fee Collector Admin restricted strictly to fee invoices and receipts.'
                          : 'Suspended by Institute Admin or Founder.'
                      }
                      responsibleParty="Institute Admin"
                      nextAction={
                        admin.status === 'active'
                          ? 'May collect fees and issue receipts for your students only.'
                          : 'Reactivate or remove to free a Fee Admin slot.'
                      }
                    />
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">{admin.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleStatus(admin)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                      admin.status === 'active'
                        ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300'
                    }`}
                  >
                    {admin.status === 'active' ? (
                      <>
                        <UserX className="h-3.5 w-3.5" /> Suspend
                      </>
                    ) : (
                      <>
                        <UserCheck className="h-3.5 w-3.5" /> Activate
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(admin)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"
                    title="Remove Fee Admin and free slot"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
