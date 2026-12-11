import React, { useState } from 'react';
import { Award, CheckCircle2, ShieldCheck } from 'lucide-react';
import { BRAND_LOGO_SRC, BRAND_NAME, BRAND_TAGLINE } from '../BrandLogo';
import { CertificateQrCode } from './CertificateQrCode';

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
  cardRole: 'student' | 'teacher' | 'institute';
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
  isValid?: boolean;
  invalidationReason?: string;
  invalidatedAt?: number | null;
  issuedByUid: string;
  issuedByName: string;
  issuedAt: number;
}

export interface InstitutionRegistrationLetter {
  letterNo: string;
  trackingId: string;
  instituteName: string;
  adminName: string;
  adminEmail: string;
  phone: string;
  address: string;
  plan: string;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason: string;
  submittedAt: number;
  reviewedAt: number | null;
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

          {/* Seal, Verification QR Code & Founder Authorized Signature */}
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

            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 flex-col items-center justify-center rounded-full border-2 border-amber-600 bg-amber-50/70 text-center">
                <Award className="h-6 w-6 text-amber-700" />
                <span className="mt-0.5 font-mono text-[8px] font-bold uppercase tracking-wider text-amber-900">
                  Verified
                </span>
              </div>
              <CertificateQrCode
                code={cert.certNo || cert.verificationCode}
                size={76}
                caption="Scan to Verify"
              />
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
// 3. PRINTABLE OFFICIAL APP PHOTO ID CARD (Student & Teacher ID Card)
// =========================================================================
export const OfficialIdCardDocument: React.FC<{ card: OfficialIdCard }> = ({ card }) => {
  const [photoError, setPhotoError] = useState(false);
  const isInstitute = card.cardRole === 'institute';
  const isTeacher = card.cardRole === 'teacher';
  const isInvalid = card.status === 'revoked' || card.isValid === false;
  const showPhoto = Boolean(card.photoUrl) && !photoError;

  const headerBg = isInvalid
    ? 'bg-red-950 text-white'
    : isInstitute
    ? 'bg-emerald-950 text-white'
    : isTeacher
    ? 'bg-slate-900 text-white'
    : 'bg-blue-900 text-white';
  const roleBand = isInvalid
    ? 'bg-red-600 text-white'
    : isInstitute
    ? 'bg-emerald-400 text-slate-950'
    : isTeacher
    ? 'bg-amber-500 text-slate-950'
    : 'bg-sky-400 text-slate-950';

  const roleStripTitle = isInstitute
    ? 'Official Institution Photo ID'
    : isTeacher
    ? 'Official Teacher Photo ID'
    : 'Official Student Photo ID';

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

      {/* Role & Live Validity Strip */}
      <div className={`flex items-center justify-between px-5 py-1.5 text-[11px] font-extrabold uppercase tracking-[0.16em] ${roleBand}`}>
        <span>{roleStripTitle}</span>
        <span className="font-mono text-[10px]">{isInvalid ? 'INVALID' : 'VALID'}</span>
      </div>

      {/* Holder Photo & Core Identity */}
      <div className="p-5">
        {isInvalid && (
          <div className="mb-3.5 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-center text-[11px] text-red-800">
            <p className="font-mono font-extrabold uppercase tracking-wider text-red-700">
              INVALID / REVOKED ID CARD
            </p>
            <p className="mt-0.5 font-medium">
              {card.invalidationReason || 'This ID Card has been invalidated by administration.'}
            </p>
          </div>
        )}

        <div className="flex items-center gap-4">
          <div className="relative flex h-28 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-slate-300 bg-slate-100 shadow-inner">
            {showPhoto ? (
              <img
                src={card.photoUrl}
                alt={card.holderName}
                onError={() => setPhotoError(true)}
                className={`h-full w-full object-cover ${isInvalid ? 'grayscale opacity-75' : ''}`}
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-center">
                <span className="font-display text-2xl font-bold text-slate-600">
                  {getInitials(card.holderName)}
                </span>
                <span className="mt-0.5 text-[9px] font-medium uppercase tracking-wider text-slate-400">
                  No Photo
                </span>
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="truncate font-display text-lg font-extrabold text-slate-900">
              {card.holderName}
            </h3>
            <p className="mt-0.5 truncate text-xs font-semibold text-blue-800">
              {card.designationOrRoll ||
                (isInstitute
                  ? 'Institution Admin / Principal'
                  : isTeacher
                  ? 'Verified Educator'
                  : 'Enrolled Student')}
            </p>
            <p className="mt-0.5 truncate text-xs text-slate-600">
              {card.departmentOrGrade ||
                (isInstitute
                  ? 'Verified Partner Institution'
                  : isTeacher
                  ? 'Academic Faculty'
                  : 'Student Member')}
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
          {card.holderEmail && (
            <div className="col-span-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Registered Email
              </p>
              <p className="mt-0.5 truncate text-slate-800">{card.holderEmail}</p>
            </div>
          )}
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
            <p
              className={`mt-0.5 font-mono text-[11px] font-semibold ${
                isInvalid ? 'text-red-700' : 'text-emerald-700'
              }`}
            >
              {card.bloodGroup || (isInvalid ? 'INVALID' : 'Verified Active')}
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

// =========================================================================
// 4. PRINTABLE INSTITUTION REGISTRATION LETTER (Shown on Tracking Page)
// =========================================================================
export const InstitutionRegistrationLetterDocument: React.FC<{
  letter: InstitutionRegistrationLetter;
}> = ({ letter }) => {
  const statusStyles =
    letter.status === 'approved'
      ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
      : letter.status === 'rejected'
      ? 'border-red-600 bg-red-50 text-red-800'
      : 'border-amber-600 bg-amber-50 text-amber-800';

  const statusHeadline =
    letter.status === 'approved'
      ? 'APPROVED & REGISTERED'
      : letter.status === 'rejected'
      ? 'REGISTRATION REJECTED'
      : 'PENDING FOUNDER VERIFICATION';

  return (
    <div className="mx-auto w-full max-w-[780px] rounded-xl border border-slate-200 bg-white p-7 text-slate-900 shadow-sm sm:p-10 print:rounded-none print:border-0 print:p-2 print:shadow-none">
      {/* Letterhead */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-5">
        <div className="space-y-1.5">
          <SafeLogoMark className="h-12" />
          <p className="text-xs font-medium text-slate-500">{BRAND_TAGLINE}</p>
          <p className="text-[11px] text-slate-500">
            Official Institution Registration &amp; Verification Registry
          </p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
            Registration Letter Ref.
          </p>
          <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900">
            {letter.letterNo}
          </p>
          <p className="mt-0.5 font-mono text-xs text-slate-600">
            Tracking ID: <span className="font-semibold text-slate-900">{letter.trackingId}</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Date: {formatDisplayDate(letter.submittedAt)}
          </p>
        </div>
      </div>

      {/* Status Stamp */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-bold text-slate-900">
          Official Institution Registration Letter
        </h2>
        <span
          className={`inline-block border px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider ${statusStyles}`}
        >
          {statusHeadline}
        </span>
      </div>

      {/* Letter Body */}
      <div className="mt-5 space-y-3.5 text-sm leading-relaxed text-slate-700">
        <p>
          To: <strong className="text-slate-900">{letter.adminName}</strong> (Institution Admin),{' '}
          <strong className="text-slate-900">{letter.instituteName}</strong>
        </p>
        <p>
          This official letter confirms that <strong className="text-slate-900">{letter.instituteName}</strong>{' '}
          submitted an institutional onboarding and verification request on{' '}
          <strong className="text-slate-900">{BRAND_NAME}</strong> on{' '}
          <span className="font-mono font-medium text-slate-900">
            {formatDisplayDate(letter.submittedAt)}
          </span>{' '}
          under Tracking Reference{' '}
          <span className="font-mono font-semibold text-slate-900">{letter.trackingId}</span>.
        </p>

        {letter.status === 'approved' && (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-900">
            <strong>Approval Confirmed:</strong> Your institution registration has been reviewed and{' '}
            <strong>APPROVED</strong> by the Platform Founder. Your Institute Admin portal is now active,
            and you may onboard teachers, students, fee collectors, and request official plan certificates.
          </p>
        )}

        {letter.status === 'pending' && (
          <p className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900">
            <strong>Verification In Progress:</strong> Your registration is currently queued for Platform
            Founder verification. Once approved, your account status will update to Approved and your
            Official Founder Certificate will be available on this tracking page.
          </p>
        )}

        {letter.status === 'rejected' && (
          <div className="rounded-lg border border-red-200 bg-red-50/80 p-3.5 text-xs text-red-900">
            <p className="font-bold uppercase tracking-wider text-red-800">
              Application Rejected — Reason Provided
            </p>
            <p className="mt-1 leading-relaxed">
              {letter.rejectionReason ||
                'Your institution registration could not be approved. Please verify your submitted institution ID and contact support.'}
            </p>
          </div>
        )}
      </div>

      {/* Submitted Institution Details Grid */}
      <div className="mt-6 grid grid-cols-2 gap-4 border-y border-slate-200 py-4 text-xs sm:grid-cols-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Institution Name
          </p>
          <p className="mt-1 font-semibold text-slate-900">{letter.instituteName}</p>
        </div>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Admin / Principal
          </p>
          <p className="mt-1 font-semibold text-slate-900">{letter.adminName}</p>
        </div>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Registered Email
          </p>
          <p className="mt-1 truncate text-slate-800">{letter.adminEmail}</p>
        </div>
        {letter.phone && (
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Contact Phone
            </p>
            <p className="mt-1 font-mono text-slate-800">{letter.phone}</p>
          </div>
        )}
        {letter.address && (
          <div className="sm:col-span-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Campus Address
            </p>
            <p className="mt-1 text-slate-800">{letter.address}</p>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="mt-7 flex flex-wrap items-end justify-between gap-4">
        <div className="text-[11px] text-slate-500">
          <p className="font-semibold text-slate-700">{BRAND_NAME} Onboarding Desk</p>
          <p>Protected by Tracking ID + Password Verification.</p>
        </div>
        <div className="text-right">
          <p className="font-display text-sm font-bold italic text-slate-900">
            Founder &amp; Platform Registry
          </p>
          <div className="mt-1 h-px w-44 bg-slate-400" />
          <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            {BRAND_NAME}
          </p>
        </div>
      </div>
    </div>
  );
};
