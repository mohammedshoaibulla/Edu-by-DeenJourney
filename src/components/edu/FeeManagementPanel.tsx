import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Loader2,
  Plus,
  Printer,
  Receipt,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useEscapeKey } from '../../lib/keyboardShortcuts';
import type { UserRole } from '../../types';

interface FeeInvoice {
  id: string;
  studentUid: string | null;
  studentName: string;
  studentEmail: string;
  title: string;
  amount: number;
  discount: number;
  promoCode: string;
  finalAmount: number;
  currency: string;
  dueDate: string;
  status: 'unpaid' | 'partial' | 'paid';
  paidAmount: number;
  receiptNo: string;
  notes: string;
  createdAt: number;
  paidAt: number | null;
}

interface FeeSummary {
  totalBilled?: number;
  totalCollected?: number;
  totalPending: number;
  totalDiscount?: number;
  myPaidAmount?: number;
  myPendingAmount?: number;
  paidCount: number;
  pendingCount: number;
}

interface ActiveOffer {
  code: string;
  bannerText: string;
  discountPercent: number;
}

interface FeeManagementPanelProps {
  role: UserRole;
}

export const FeeManagementPanel: React.FC<FeeManagementPanelProps> = ({ role }) => {
  const isRestrictedRole = role === 'teacher';
  const canManage = role === 'founder' || role === 'institute' || role === 'fee_admin';
  const [invoices, setInvoices] = useState<FeeInvoice[]>([]);
  const [summary, setSummary] = useState<FeeSummary>({
    totalBilled: 0,
    totalCollected: 0,
    totalPending: 0,
    totalDiscount: 0,
    paidCount: 0,
    pendingCount: 0,
  });
  const [activeOffer, setActiveOffer] = useState<ActiveOffer | null>(null);
  const [students, setStudents] = useState<{ uid: string; name: string; email: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Create invoice form
  const [showCreate, setShowCreate] = useState(false);
  const [studentUid, setStudentUid] = useState('');
  const [studentName, setStudentName] = useState('');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('2500');
  const [currency, setCurrency] = useState('INR');
  const [dueDate, setDueDate] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [promoPreview, setPromoPreview] = useState<{
    valid: boolean;
    discountAmount: number;
    finalAmount: number;
    message: string;
  } | null>(null);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Student/Parent promo checkout input per invoice
  const [checkoutPromoById, setCheckoutPromoById] = useState<Record<string, string>>({});
  const [receiptInvoice, setReceiptInvoice] = useState<FeeInvoice | null>(null);
  useEscapeKey(Boolean(receiptInvoice), () => setReceiptInvoice(null));

  const loadData = useCallback(async () => {
    if (isRestrictedRole) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [feeRes, dirRes] = await Promise.all([
        apiFetch<{ invoices: FeeInvoice[]; summary: FeeSummary; activeOffer: ActiveOffer | null }>('/api/suite/fees'),
        canManage
          ? apiFetch<{ students: { uid: string; name: string; email: string }[] }>('/api/suite/directory')
          : Promise.resolve({ students: [] }),
      ]);
      setInvoices(feeRes.invoices || []);
      setSummary(
        feeRes.summary || {
          totalBilled: 0,
          totalCollected: 0,
          totalPending: 0,
          totalDiscount: 0,
          myPaidAmount: 0,
          myPendingAmount: 0,
          paidCount: 0,
          pendingCount: 0,
        }
      );
      setActiveOffer(feeRes.activeOffer || null);
      setStudents(dirRes.students || []);
    } catch (err: any) {
      setError(err?.message || 'Could not load fee invoices.');
    } finally {
      setLoading(false);
    }
  }, [canManage, isRestrictedRole]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (isRestrictedRole) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        Fee details and student billing records are strictly private and restricted to Institute Admins, designated Fee Admins, the Founder, and the respective student/parent.
      </div>
    );
  }

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const handleValidatePromo = async () => {
    if (!promoCode.trim()) return;
    try {
      const res = await apiFetch<any>('/api/suite/fees/validate-promo', {
        method: 'POST',
        body: JSON.stringify({ code: promoCode.trim(), amount: Number(amount) || 0 }),
      });
      setPromoPreview(res);
    } catch (err: any) {
      setError(err?.message || 'Promo validation failed.');
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await apiFetch('/api/suite/fees', {
        method: 'POST',
        body: JSON.stringify({
          studentUid: studentUid || undefined,
          studentName: studentName.trim(),
          title: title.trim(),
          amount: Number(amount) || 0,
          currency,
          dueDate,
          promoCode: promoCode.trim(),
          notes: notes.trim(),
        }),
      });
      setShowCreate(false);
      setStudentUid('');
      setStudentName('');
      setTitle('');
      setAmount('2500');
      setPromoCode('');
      setPromoPreview(null);
      setNotes('');
      showToast('Fee invoice created successfully.');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to create fee invoice.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordPayment = async (inv: FeeInvoice) => {
    setError('');
    try {
      const code = checkoutPromoById[inv.id] || '';
      const res = await apiFetch<{ status: string; receiptNo: string }>(`/api/suite/fees/${inv.id}/pay`, {
        method: 'PATCH',
        body: JSON.stringify({ promoCode: code || undefined }),
      });
      showToast(`Payment confirmed! Receipt ${res.receiptNo} generated.`);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not record payment.');
    }
  };

  const handleDeleteInvoice = async (id: string) => {
    try {
      await apiFetch(`/api/suite/fees/${id}`, { method: 'DELETE' });
      showToast('Invoice deleted.');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not delete invoice.');
    }
  };

  const currencySymbol = (c: string) =>
    c === 'USD' ? '$' : c === 'EUR' ? '€' : c === 'GBP' ? '£' : '₹';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-400">
            <Receipt className="h-4 w-4" />
            Fee Management &amp; Promo Checkout
          </div>
          <h2 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
            {canManage ? 'Student Invoices, Receipts & Revenue' : 'Fee Invoices, Promo Discounts & Receipts'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Connected live to Founder Pricing &amp; Offers promo codes with instant printable receipts.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {activeOffer && activeOffer.code && (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
              <Tag className="h-3.5 w-3.5" />
              Active Offer: <span className="font-mono font-bold">{activeOffer.code}</span> ({activeOffer.discountPercent}% OFF)
            </div>
          )}
          {canManage && (
            <button
              onClick={() => setShowCreate((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              New Fee Invoice
            </button>
          )}
        </div>
      </div>

      {/* Summary Stats — institutional revenue KPIs restricted to Founder/Institute/Fee Admin */}
      {canManage ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500">Total Billed</p>
            <p className="mt-1 font-display text-2xl font-extrabold text-slate-900 dark:text-white">
              ₹{(summary.totalBilled ?? 0).toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500">Collected ({summary.paidCount} paid)</p>
            <p className="mt-1 font-display text-2xl font-extrabold text-emerald-600">
              ₹{(summary.totalCollected ?? 0).toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500">Pending Balance ({summary.pendingCount})</p>
            <p className="mt-1 font-display text-2xl font-extrabold text-amber-600">
              ₹{(summary.totalPending ?? 0).toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500">Promo Discounts Granted</p>
            <p className="mt-1 font-display text-2xl font-extrabold text-blue-600">
              ₹{(summary.totalDiscount ?? 0).toLocaleString()}
            </p>
          </div>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500">Paid Invoices ({summary.paidCount})</p>
            <p className="mt-1 font-display text-2xl font-extrabold text-emerald-600">
              ₹{(summary.myPaidAmount ?? 0).toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500">My Pending Balance ({summary.pendingCount})</p>
            <p className="mt-1 font-display text-2xl font-extrabold text-amber-600">
              ₹{(summary.myPendingAmount ?? summary.totalPending ?? 0).toLocaleString()}
            </p>
          </div>
        </div>
      )}

      {toast && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200">
          {toast}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Create Invoice Form */}
      {showCreate && canManage && (
        <form
          onSubmit={handleCreateInvoice}
          className="space-y-4 rounded-xl border border-blue-200 bg-blue-50/40 p-5 dark:border-blue-900/50 dark:bg-blue-950/20"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-slate-900 dark:text-white">Create Student Fee Invoice</h3>
            <button type="button" onClick={() => setShowCreate(false)} className="text-slate-500 hover:text-slate-800">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Select Enrolled Student</label>
              <select
                value={studentUid}
                onChange={(e) => {
                  const uid = e.target.value;
                  setStudentUid(uid);
                  const found = students.find((s) => s.uid === uid);
                  if (found) setStudentName(found.name);
                }}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">-- Choose student (or enter name manually) --</option>
                {students.map((s) => (
                  <option key={s.uid} value={s.uid}>
                    {s.name} ({s.email})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Student Name *</label>
              <input
                required
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="Student full name"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Invoice Title *</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Term 1 Tuition Fee"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Amount *</label>
              <div className="mt-1 flex gap-1.5">
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                </select>
                <input
                  required
                  type="number"
                  min={1}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Promo / Offer Code</label>
              <div className="mt-1 flex gap-1.5">
                <input
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  placeholder={activeOffer?.code || 'Optional code'}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs uppercase dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="button"
                  onClick={handleValidatePromo}
                  className="shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Check
                </button>
              </div>
              {promoPreview && (
                <p className={`mt-1 text-[11px] font-medium ${promoPreview.valid ? 'text-emerald-700' : 'text-rose-600'}`}>
                  {promoPreview.message}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Create Invoice
            </button>
          </div>
        </form>
      )}

      {/* Invoices List */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading invoices...
          </div>
        ) : invoices.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            No fee invoices recorded yet. {canManage ? 'Click "New Fee Invoice" to bill a student.' : 'Your invoices and receipts will appear here.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {invoices.map((inv) => (
              <div key={inv.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-slate-900 dark:text-white">{inv.title}</p>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-bold uppercase ${
                        inv.status === 'paid'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                      }`}
                    >
                      {inv.status}
                    </span>
                    {inv.promoCode && (
                      <span className="rounded-md bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                        {inv.promoCode} (-{currencySymbol(inv.currency)}{inv.discount})
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {inv.studentName} {inv.dueDate ? `· Due ${inv.dueDate}` : ''} {inv.receiptNo ? `· Receipt ${inv.receiptNo}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="text-right mr-2">
                    <p className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                      {currencySymbol(inv.currency)}{inv.finalAmount.toLocaleString()}
                    </p>
                    {inv.discount > 0 && (
                      <p className="font-mono text-[11px] text-slate-400 line-through">
                        {currencySymbol(inv.currency)}{inv.amount.toLocaleString()}
                      </p>
                    )}
                  </div>

                  {inv.status !== 'paid' && (
                    <div className="flex items-center gap-1.5">
                      {!inv.promoCode && activeOffer && (
                        <input
                          value={checkoutPromoById[inv.id] || ''}
                          onChange={(e) =>
                            setCheckoutPromoById((prev) => ({ ...prev, [inv.id]: e.target.value.toUpperCase() }))
                          }
                          placeholder="Promo code"
                          className="w-24 rounded-lg border border-slate-200 px-2 py-1.5 font-mono text-xs uppercase dark:border-slate-700 dark:bg-slate-800"
                        />
                      )}
                      <button
                        onClick={() => handleRecordPayment(inv)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        {canManage ? 'Mark Paid' : 'Pay & Get Receipt'}
                      </button>
                    </div>
                  )}

                  {inv.status === 'paid' && (
                    <button
                      onClick={() => setReceiptInvoice(inv)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Receipt
                    </button>
                  )}

                  {canManage && role !== 'fee_admin' && (
                    <button
                      onClick={() => handleDeleteInvoice(inv.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                      title="Delete invoice"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Printable Receipt Modal */}
      {receiptInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-blue-600">EDU by DeenJourney Official Fee Receipt</p>
                <h3 className="mt-1 font-display text-lg font-extrabold text-slate-900 dark:text-white">
                  {receiptInvoice.receiptNo || 'PAID RECEIPT'}
                </h3>
              </div>
              <button onClick={() => setReceiptInvoice(null)} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Student</span><span className="font-semibold">{receiptInvoice.studentName}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Description</span><span className="font-semibold">{receiptInvoice.title}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Base Fee</span><span className="font-mono">{currencySymbol(receiptInvoice.currency)}{receiptInvoice.amount}</span></div>
              {receiptInvoice.discount > 0 && (
                <div className="flex justify-between text-emerald-700"><span>Promo ({receiptInvoice.promoCode})</span><span className="font-mono">-{currencySymbol(receiptInvoice.currency)}{receiptInvoice.discount}</span></div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base font-bold dark:border-slate-800">
                <span>Total Paid</span>
                <span className="font-mono text-emerald-600">{currencySymbol(receiptInvoice.currency)}{receiptInvoice.paidAmount}</span>
              </div>
              <div className="flex items-center gap-1.5 pt-2 text-xs text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                Paid on {receiptInvoice.paidAt ? new Date(receiptInvoice.paidAt).toLocaleString() : new Date().toLocaleDateString()}
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Printer className="h-4 w-4" /> Print / Save PDF
              </button>
              <button
                onClick={() => setReceiptInvoice(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
