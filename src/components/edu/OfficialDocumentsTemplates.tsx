import React, { useState } from 'react';
import { Award, CheckCircle2, ShieldCheck } from 'lucide-react';
import { BRAND_LOGO_SRC, BRAND_NAME, BRAND_TAGLINE } from '../BrandLogo';

export interface InstitutionPlanBill {
  id: string;
  billNo: string;
  instituteId: string;
  instituteName: string;
  instituteEmail: string;
  instituteAddress: string;
  institutePhone: string;
  planType: 'standard' | 'custom';
  planName: string;
  billingCycle: 'monthly' | 'quarterly' | 'annual' | 'one_time' | 'custom';
  customFeatures: string[];
  maxTeachers: number;
  maxStudents: number;
  aiDailyLimit: number;
  subtotal: number;
  discount: number;
  taxPercent: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  currency: string;
  status: 'requested' | 'unpaid' | 'partial' | 'paid' | 'cancelled';
  paymentMethod: string;
  paymentReference: string;
  validFrom: string;
  validUntil: string;
  notes: string;
  issuedByUid: string;
  issuedByName: string;
  createdAt: number;
  paidAt: number | null;
}

export interface InstitutionCertificate {
  id: string;
  certNo: string;
  verificationCode: string;
  instituteId: string;
  instituteName: string;
  principalName: string;
  instituteAddress: string;
  billId: string | null;
  certificateTitle: string;
  planName: string;
  summaryText: string;
  validFrom: string;
  validUntil: string;
  issuedByUid: string;
  issuedByName: string;
  status: 'active' | 'revoked';
  issuedAt: number;
}

export interface OfficialIdCard {
  id: string;
  cardNo: string;
  verificationCode: string;
  userId: string;
  cardRole: 'student' | 'teacher';
  holderName: string;
  holderEmail: string;
  photoUrl: string;
  instituteId: string | null;
  instituteName: string;
  departmentOrGrade: string;
  designationOrRoll: string;
  emergencyContact: string;
  bloodGroup: string;
  validFrom: string;
  validUntil: string;
  status: 'active' | 'revoked';
  issuedByUid: string;
  issuedByName: string;
  issuedAt: number;
}

const CURRENCY_SYMBOL: Record<string, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
  AED: 'AED ',
};

export function formatMoney(amount: number, currency = 'INR'): string {
  const sym = CURRENCY_SYMBOL[currency] || `${currency} `;
  return `${sym}${Number(amount || 0).toLocaleString('en-IN')}`;
}

export function formatCycle(cycle: string): string {
  switch (cycle) {
    case 'monthly':
      return 'Monthly';
    case 'quarterly':
      return 'Quarterly';
    case 'annual':
      return 'Annual';
    case 'one_time':
      return 'One-Time License';
    case 'custom':
      return 'Custom Term';
    default:
      return cycle;
  }
}

export function formatDisplayDate(val?: string | number | null): string {
  if (!val) return '—';
  const d = typeof val === 'number' ? new Date(val) : new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function getInitials(name: string): string {
  const parts = String(name || 'U')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const SafeLogoMark: React.FC<{ className?: string }> = ({ className = 'h-12' }) => {
  const [imgFailed, setImgFailed] = useState(false);
  if (imgFailed) {
    return (
      <div className="inline-flex items-center gap-2 font-display text-base font-bold text-slate-900">
        <ShieldCheck className="h-6 w-6 text-blue-700" />
        <span>{BRAND_NAME}</span>
      </div>
    );
  }
  return (
    <img
      src={BRAND_LOGO_SRC}
      alt={BRAND_NAME}
      onError={() => setImgFailed(true)}
      className={`${className} w-auto select-none object-contain`}
    />
  );
};

// =========================================================================
// 1. PRINTABLE INSTITUTION PLAN & CUSTOM PLAN BILL (Founder -> School)
// =========================================================================
export const InstitutionPlanBillDocument: React.FC<{ bill: InstitutionPlanBill }> = ({ bill }) => {
  const balanceDue = Math.max(0, bill.totalAmount - bill.paidAmount);
  const statusColor =
    bill.status === 'paid'
      ? 'text-emerald-700 border-emerald-600'
      : bill.status === 'cancelled'
      ? 'text-red-700 border-red-600'
      : bill.status === 'requested'
      ? 'text-blue-700 border-blue-600'
      : 'text-amber-700 border-amber-600';

  return (
    <div className="mx-auto w-full max-w-[780px] rounded-xl border border-slate-200 bg-white p-7 text-slate-900 shadow-sm sm:p-9 print:rounded-none print:border-0 print:p-2 print:shadow-none">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-5">
        <div className="space-y-1.5">
          <SafeLogoMark className="h-12" />
          <p className="text-xs font-medium text-slate-500">{BRAND_TAGLINE}</p>
          <p className="text-[11px] text-slate-500">
            Official Institution Subscription & Custom Plan Billing Desk
          </p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">
            {bill.planType === 'custom' ? 'Custom Plan Tax Invoice' : 'Subscription Plan Bill'}
          </p>
          <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
            {bill.billNo}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Issued: <span className="font-medium text-slate-900">{formatDisplayDate(bill.createdAt)}</span>
          </p>
          <div className="mt-2 inline-block">
            <span
              className={`inline-block border px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider ${statusColor}`}
            >
              {bill.status}
            </span>
          </div>
        </div>
      </div>

      {/* Billed To & Subscription Term */}
      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            Billed To Institution / School
          </p>
          <p className="mt-1 font-display text-base font-bold text-slate-900">
            {bill.instituteName}
          </p>
          {bill.instituteEmail && (
            <p className="mt-0.5 text-xs text-slate-600">{bill.instituteEmail}</p>
          )}
          {bill.institutePhone && (
            <p className="mt-0.5 font-mono text-xs text-slate-600">{bill.institutePhone}</p>
          )}
          {bill.instituteAddress && (
            <p className="mt-1 text-xs leading-relaxed text-slate-600">{bill.instituteAddress}</p>
          )}
        </div>
        <div className="sm:text-right">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            Plan Entitlements & Validity
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-900">{bill.planName}</p>
          <p className="mt-0.5 text-xs text-slate-600">
            Billing Cycle: <span className="font-medium text-slate-900">{formatCycle(bill.billingCycle)}</span>
          </p>
          <p className="mt-0.5 text-xs text-slate-600">
            Validity:{' '}
            <span className="font-mono font-medium text-slate-900">
              {formatDisplayDate(bill.validFrom)} – {formatDisplayDate(bill.validUntil)}
            </span>
          </p>
          <p className="mt-1 font-mono text-xs text-slate-600 tabular-nums">
            Seats: Up to {bill.maxTeachers} teachers · {bill.maxStudents} students · {bill.aiDailyLimit} AI/day
          </p>
        </div>
      </div>

      {/* Line Item Table */}
      <div className="mt-6 overflow-x-auto border border-slate-200">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              <th className="px-4 py-2.5">Description & Included Features</th>
              <th className="px-4 py-2.5 text-right">Term</th>
              <th className="px-4 py-2.5 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-slate-200 align-top">
              <td className="px-4 py-3.5">
                <p className="font-semibold text-slate-900">
                  {bill.planName}{' '}
                  <span className="font-normal text-slate-500">
                    ({bill.planType === 'custom' ? 'Custom Institution Plan' : 'Standard Plan'})
                  </span>
                </p>
                {bill.customFeatures.length > 0 && (
                  <ul className="mt-2 space-y-1 text-[11px] text-slate-600">
                    {bill.customFeatures.map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </td>
              <td className="px-4 py-3.5 text-right text-slate-700">{formatCycle(bill.billingCycle)}</td>
              <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                {formatMoney(bill.subtotal, bill.currency)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Totals & Payment Details */}
      <div className="mt-5 grid gap-6 sm:grid-cols-2">
        <div className="space-y-1.5 text-xs text-slate-600">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            Payment & Notes
          </p>
          {bill.paymentMethod && (
            <p>
              Payment Mode: <span className="font-medium text-slate-900">{bill.paymentMethod}</span>
            </p>
          )}
          {bill.paymentReference && (
            <p>
              Reference No.:{' '}
              <span className="font-mono font-medium text-slate-900">{bill.paymentReference}</span>
            </p>
          )}
          {bill.paidAt && (
            <p>
              Paid On: <span className="font-medium text-slate-900">{formatDisplayDate(bill.paidAt)}</span>
            </p>
          )}
          {bill.notes && <p className="pt-1 leading-relaxed text-slate-600">{bill.notes}</p>}
        </div>

        <div className="space-y-1.5 border-t border-slate-200 pt-3 text-xs sm:border-t-0 sm:pt-0">
          <div className="flex items-center justify-between text-slate-600">
            <span>Subtotal</span>
            <span className="font-mono tabular-nums text-slate-900">
              {formatMoney(bill.subtotal, bill.currency)}
            </span>
          </div>
          {bill.discount > 0 && (
            <div className="flex items-center justify-between text-emerald-700">
              <span>Institutional Discount</span>
              <span className="font-mono tabular-nums">
                -{formatMoney(bill.discount, bill.currency)}
              </span>
            </div>
          )}
          {bill.taxPercent > 0 && (
            <div className="flex items-center justify-between text-slate-600">
              <span>Tax ({bill.taxPercent}%)</span>
              <span className="font-mono tabular-nums text-slate-900">
                {formatMoney(bill.taxAmount, bill.currency)}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between border-t border-slate-900 pt-2 text-sm font-bold text-slate-900">
            <span>Total Payable</span>
            <span className="font-mono tabular-nums">
              {formatMoney(bill.totalAmount, bill.currency)}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-600">
            <span>Amount Paid</span>
            <span className="font-mono font-semibold tabular-nums text-emerald-700">
              {formatMoney(bill.paidAmount, bill.currency)}
            </span>
          </div>
          <div className="flex items-center justify-between font-medium text-slate-900">
            <span>Balance Due</span>
            <span className="font-mono font-bold tabular-nums">
              {formatMoney(balanceDue, bill.currency)}
            </span>
          </div>
        </div>
      </div>

      {/* Authorized Signature */}
      <div className="mt-8 flex flex-wrap items-end justify-between gap-4 border-t border-slate-200 pt-5">
        <div className="text-[11px] text-slate-500">
          <p className="font-semibold text-slate-700">{BRAND_NAME}</p>
          <p>Computer-generated official institution bill authorized by Platform Admin.</p>
        </div>
        <div className="text-right">
          <p className="font-display text-sm font-bold italic text-slate-900">{bill.issuedByName}</p>
          <div className="mt-1 h-px w-44 bg-slate-400" />
          <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Founder & Platform Admin · {BRAND_NAME}
          </p>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 2. PRINTABLE OFFICIAL INSTITUTION CERTIFICATE (With App Logo & Details)
// =========================================================================
export const InstitutionCertificateDocument: React.FC<{ cert: InstitutionCertificate }> = ({
  cert,
}) => {
  return (
    <div className="mx-auto w-full max-w-[820px] bg-white p-4 text-slate-900 shadow-sm print:p-0 print:shadow-none">
      {/* Double-ruled institutional certificate frame */}
      <div className="relative border-[3px] border-slate-900 p-2">
        <div className="border border-amber-600/80 px-7 py-8 sm:px-12 sm:py-10">
          {cert.status === 'revoked' && (
            <div className="mb-4 border border-red-600 bg-red-50 px-3 py-1.5 text-center font-mono text-xs font-bold uppercase tracking-widest text-red-700">
              REVOKED CERTIFICATE — NO LONGER VALID
            </div>
          )}

          {/* Top Bar: App Logo & Official Registry Code */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
            <div className="flex items-center gap-3">
              <SafeLogoMark className="h-14" />
              <div className="border-l border-slate-200 pl-3">
                <p className="font-display text-sm font-bold text-slate-900">{BRAND_NAME}</p>
                <p className="text-[11px] text-slate-500">{BRAND_TAGLINE}</p>
              </div>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                Certificate No.
              </p>
              <p className="font-mono text-sm font-bold tabular-nums text-slate-900">
                {cert.certNo}
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                Verify: <span className="font-semibold text-slate-800">{cert.verificationCode}</span>
              </p>
            </div>
          </div>

          {/* Center Title & Recipient Institution */}
          <div className="mt-8 text-center">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.25em] text-amber-700">
              Official Accreditation & Plan Authorization
            </p>
            <h2 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {cert.certificateTitle}
            </h2>
            <p className="mt-5 text-xs uppercase tracking-[0.18em] text-slate-500">
              Proudly Presented To
            </p>
            <p className="mt-2 font-display text-2xl font-bold text-blue-900 sm:text-3xl">
              {cert.instituteName}
            </p>
            {cert.instituteAddress && (
              <p className="mt-1 text-xs text-slate-600">{cert.instituteAddress}</p>
            )}

            <p className="mx-auto mt-5 max-w-2xl text-sm leading-relaxed text-slate-700">
              {cert.summaryText}
            </p>
          </div>

          {/* Basic Institution & Plan Details Grid */}
          <div className="mt-7 grid grid-cols-2 gap-4 border-y border-slate-200 py-4 text-left sm:grid-cols-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Authorized Plan
              </p>
              <p className="mt-1 text-xs font-bold text-slate-900">{cert.planName}</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Head / Principal
              </p>
              <p className="mt-1 text-xs font-semibold text-slate-900">
                {cert.principalName || 'Institution Admin'}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Valid From
              </p>
              <p className="mt-1 font-mono text-xs font-semibold tabular-nums text-slate-900">
                {formatDisplayDate(cert.validFrom || cert.issuedAt)}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Valid Until
              </p>
              <p className="mt-1 font-mono text-xs font-semibold tabular-nums text-slate-900">
                {formatDisplayDate(cert.validUntil)}
              </p>
            </div>
          </div>

          {/* Seal & Founder Authorized Signature */}
          <div className="mt-8 flex flex-wrap items-end justify-between gap-6">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Date of Issuance
              </p>
              <p className="mt-1 font-mono text-xs font-semibold text-slate-900">
                {formatDisplayDate(cert.issuedAt)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Issued exclusively by {BRAND_NAME} Admin Authority
              </p>
            </div>

            <div className="flex h-16 w-16 flex-col items-center justify-center rounded-full border-2 border-amber-600 bg-amber-50/70 text-center">
              <Award className="h-6 w-6 text-amber-700" />
              <span className="mt-0.5 font-mono text-[8px] font-bold uppercase tracking-wider text-amber-900">
                Verified
              </span>
            </div>

            <div className="text-right">
              <p className="font-display text-base font-bold italic text-slate-900">
                {cert.issuedByName}
              </p>
              <div className="mt-1 h-px w-48 bg-slate-800" />
              <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-600">
                Founder & Admin · {BRAND_NAME}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 3. PRINTABLE OFFICIAL APP ID CARD (Student ID Card & Teacher ID Card)
// =========================================================================
export const OfficialIdCardDocument: React.FC<{ card: OfficialIdCard }> = ({ card }) => {
  const [photoError, setPhotoError] = useState(false);
  const isTeacher = card.cardRole === 'teacher';
  const showPhoto = Boolean(card.photoUrl) && !photoError;

  const headerBg = isTeacher ? 'bg-slate-900 text-white' : 'bg-blue-900 text-white';
  const roleBand = isTeacher
    ? 'bg-amber-500 text-slate-950'
    : 'bg-sky-400 text-slate-950';

  return (
    <div className="mx-auto w-full max-w-[440px] overflow-hidden rounded-2xl border-2 border-slate-900 bg-white text-slate-900 shadow-md print:shadow-none">
      {/* Top Identity Header with App Logo */}
      <div className={`flex items-center justify-between gap-3 px-5 py-3.5 ${headerBg}`}>
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center rounded-md bg-white px-2 py-1">
            <SafeLogoMark className="h-7" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-display text-xs font-bold tracking-wide text-white">
              {BRAND_NAME}
            </p>
            <p className="truncate text-[10px] text-slate-300">{BRAND_TAGLINE}</p>
          </div>
        </div>
        <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300">
          {card.cardNo}
        </span>
      </div>

      {/* Role Strip */}
      <div className={`flex items-center justify-between px-5 py-1.5 text-[11px] font-extrabold uppercase tracking-[0.16em] ${roleBand}`}>
        <span>{isTeacher ? 'Official Teacher ID Card' : 'Official Student ID Card'}</span>
        <span className="font-mono text-[10px]">{card.status === 'active' ? 'ACTIVE' : 'REVOKED'}</span>
      </div>

      {/* Holder Photo & Core Identity */}
      <div className="p-5">
        {card.status === 'revoked' && (
          <div className="mb-3 rounded border border-red-300 bg-red-50 px-3 py-1.5 text-center font-mono text-[11px] font-bold uppercase text-red-700">
            This ID Card has been revoked by Admin
          </div>
        )}

        <div className="flex items-center gap-4">
          <div className="flex h-24 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-slate-200 bg-slate-100">
            {showPhoto ? (
              <img
                src={card.photoUrl}
                alt={card.holderName}
                onError={() => setPhotoError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="font-display text-2xl font-bold text-slate-600">
                {getInitials(card.holderName)}
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="truncate font-display text-lg font-extrabold text-slate-900">
              {card.holderName}
            </h3>
            <p className="mt-0.5 truncate text-xs font-semibold text-blue-800">
              {card.designationOrRoll || (isTeacher ? 'Verified Educator' : 'Enrolled Student')}
            </p>
            <p className="mt-0.5 truncate text-xs text-slate-600">
              {card.departmentOrGrade || (isTeacher ? 'Academic Faculty' : 'Student Member')}
            </p>
            <p className="mt-1.5 truncate text-[11px] font-medium text-slate-500">
              {card.instituteName}
            </p>
          </div>
        </div>

        {/* Metadata Table */}
        <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-slate-200 pt-4 text-xs">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              ID Card Number
            </p>
            <p className="mt-0.5 font-mono font-bold tabular-nums text-slate-900">{card.cardNo}</p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Verification Code
            </p>
            <p className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
              {card.verificationCode}
            </p>
          </div>
          <div className="col-span-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Registered Email
            </p>
            <p className="mt-0.5 truncate text-slate-800">{card.holderEmail || '—'}</p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Valid Period
            </p>
            <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-900">
              {formatDisplayDate(card.validFrom)} – {formatDisplayDate(card.validUntil)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              {card.bloodGroup ? 'Blood Group' : 'Card Status'}
            </p>
            <p className="mt-0.5 font-mono text-[11px] font-semibold text-slate-900">
              {card.bloodGroup || (card.status === 'active' ? 'Verified Active' : 'Revoked')}
            </p>
          </div>
          {card.emergencyContact && (
            <div className="col-span-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Emergency Contact
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-slate-800">{card.emergencyContact}</p>
            </div>
          )}
        </div>

        {/* Footer Authorization */}
        <div className="mt-5 flex items-end justify-between border-t border-slate-200 pt-3">
          <div>
            <p className="text-[10px] text-slate-500">Issued by Platform Admin</p>
            <p className="font-mono text-[10px] text-slate-600">
              {formatDisplayDate(card.issuedAt)}
            </p>
          </div>
          <div className="text-right">
            <p className="font-display text-xs font-bold italic text-slate-900">
              {card.issuedByName}
            </p>
            <p className="text-[9px] font-semibold uppercase tracking-wider text-slate-500">
              Authorized Signatory
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
