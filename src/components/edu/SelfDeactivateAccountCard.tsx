import React, { useState } from 'react';
import { AlertTriangle, ShieldAlert, UserX, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useEscapeKey } from '../../lib/keyboardShortcuts';

interface SelfDeactivateAccountCardProps {
  role: 'student' | 'teacher';
  onDeactivated: () => void;
}

export const SelfDeactivateAccountCard: React.FC<SelfDeactivateAccountCardProps> = ({
  role,
  onDeactivated,
}) => {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEscapeKey(open, () => {
    if (!busy) setOpen(false);
  });

  const handleConfirmDeactivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError('Enter your current password to confirm deactivation.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await apiFetch('/api/auth/deactivate-account', {
        method: 'POST',
        body: JSON.stringify({ password, reason: reason.trim() }),
      });
      setOpen(false);
      onDeactivated();
    } catch (err: any) {
      setError(err?.message || 'Could not deactivate account.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-red-200 bg-red-50/50 p-5 dark:border-red-900/50 dark:bg-red-950/20">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-xl">
          <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <h3 className="font-display text-sm font-bold">
              Deactivate My {role === 'teacher' ? 'Teacher' : 'Student'} Account
            </h3>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
            If you deactivate your account, you will be signed out immediately and your Official EDU
            by DeenJourney Photo ID Card will automatically become{' '}
            <strong className="text-red-700 dark:text-red-400">INVALID</strong> across ID Card
            Verification and the Approval Tracking system.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setPassword('');
            setReason('');
            setError('');
            setOpen(true);
          }}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-600 hover:text-white dark:border-red-800 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-700 dark:hover:text-white"
        >
          <UserX className="h-3.5 w-3.5" />
          Deactivate Account
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <form
            onSubmit={handleConfirmDeactivate}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
                <AlertTriangle className="h-4 w-4" />
                <h4 className="font-display text-sm font-bold">Confirm Account Deactivation</h4>
              </div>
              <button type="button" onClick={() => !busy && setOpen(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Deactivating your account will immediately suspend login access and permanently mark
              your Official Photo ID Card as <strong>INVALID</strong>. Enter your password to
              confirm.
            </p>

            {error && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                {error}
              </div>
            )}

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Account Password
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your current password"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Reason (Optional)
                </label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g., Completed course / transferring institution"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setOpen(false)}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {busy ? 'Deactivating...' : 'Deactivate & Invalidate ID Card'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
