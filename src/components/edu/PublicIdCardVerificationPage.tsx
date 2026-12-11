import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BadgeCheck,
  CheckCircle2,
  IdCard,
  Printer,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { BRAND_NAME, BRAND_TAGLINE, BrandLogo } from '../BrandLogo';
import { CertificateQrCode } from './CertificateQrCode';
import {
  InstitutionCertificateDocument,
  OfficialIdCardDocument,
  formatDisplayDate,
  type InstitutionCertificate,
  type OfficialIdCard,
} from './OfficialDocumentsTemplates';

interface VerifyIdCardResponse {
  found: boolean;
  isValid: boolean;
  statusLabel: string;
  invalidationReason: string;
  verifiedAt: number;
  card?: OfficialIdCard;
}

interface VerifiedStudentCertificate {
  id: string;
  verificationCode: string;
  studentName: string;
  instituteName: string;
  title: string;
  category: string;
  description: string;
  issuedByName: string;
  issuedAt: number;
}

interface VerifyCertificateResponse {
  found: boolean;
  certificateKind?: 'institution' | 'student';
  isValid: boolean;
  statusLabel: string;
  invalidationReason: string;
  verifiedAt: number;
  institutionCertificate?: InstitutionCertificate;
  studentCertificate?: VerifiedStudentCertificate;
}

interface PublicIdCardVerificationPageProps {
  initialTab?: 'id_card' | 'certificate';
  initialCode?: string;
}

export const PublicIdCardVerificationPage: React.FC<PublicIdCardVerificationPageProps> = ({
  initialTab = 'id_card',
  initialCode,
}) => {
  const [activeTab, setActiveTab] = useState<'id_card' | 'certificate'>(initialTab);

  // ID Card state
  const [idQuery, setIdQuery] = useState('');
  const [idLoading, setIdLoading] = useState(false);
  const [idError, setIdError] = useState('');
  const [idResult, setIdResult] = useState<VerifyIdCardResponse | null>(null);

  // Certificate state
  const [certQuery, setCertQuery] = useState('');
  const [certLoading, setCertLoading] = useState(false);
  const [certError, setCertError] = useState('');
  const [certResult, setCertResult] = useState<VerifyCertificateResponse | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Auto-verify when opened via a scanned certificate / ID QR link (?view=verify_cert&code=...)
  useEffect(() => {
    const cleaned = String(initialCode || '').trim().toUpperCase();
    if (!cleaned) return;
    if (initialTab === 'certificate') {
      setCertQuery(cleaned);
      runCertVerification(cleaned);
    } else {
      setIdQuery(cleaned);
      runIdVerification(cleaned);
    }
  }, [initialCode, initialTab]);

  const handlePrintSheet = () => {
    document.body.classList.add('printing-official-document');
    const cleanup = () => {
      document.body.classList.remove('printing-official-document');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => {
      window.print();
      setTimeout(cleanup, 1200);
    }, 80);
  };

  const runIdVerification = async (code: string) => {
    const cleaned = code.trim().toUpperCase();
    if (!cleaned) {
      setIdError('Enter an ID Card Number (e.g., EDU-STU-2026-0501) or Verification Code.');
      return;
    }
    setIdLoading(true);
    setIdError('');
    setIdResult(null);
    try {
      const res = await apiFetch<VerifyIdCardResponse>('/api/public/verify-id-card', {
        method: 'POST',
        body: JSON.stringify({ query: cleaned }),
      });
      setIdResult(res);
    } catch (err: any) {
      setIdResult(null);
      setIdError(err?.message || 'No official EDU by DeenJourney ID Card matched that code.');
    } finally {
      setIdLoading(false);
    }
  };

  const runCertVerification = async (code: string) => {
    const cleaned = code.trim().toUpperCase();
    if (!cleaned) {
      setCertError(
        'Enter a Certificate Number (e.g., EDU-CERT-2026-4102) or Verification Code (e.g., VRF-ALN26X).'
      );
      return;
    }
    setCertLoading(true);
    setCertError('');
    setCertResult(null);
    try {
      const res = await apiFetch<VerifyCertificateResponse>('/api/public/verify-certificate', {
        method: 'POST',
        body: JSON.stringify({ query: cleaned }),
      });
      setCertResult(res);
    } catch (err: any) {
      setCertResult(null);
      setCertError(err?.message || 'No official EDU by DeenJourney certificate matched that code.');
    } finally {
      setCertLoading(false);
    }
  };

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
        {/* Top Mode Switcher Tabs */}
        <div className="mb-6 flex flex-wrap items-center gap-2 border-b border-slate-200 pb-4 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab('id_card')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition sm:text-sm ${
              activeTab === 'id_card'
                ? 'bg-slate-900 text-white shadow-sm dark:bg-blue-600'
                : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <IdCard className="h-4 w-4" />
            Verify ID Card
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('certificate')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition sm:text-sm ${
              activeTab === 'certificate'
                ? 'bg-slate-900 text-white shadow-sm dark:bg-blue-600'
                : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Award className="h-4 w-4" />
            Verify Certificate
          </button>
        </div>

        {/* ============================================================= */}
        {/* TAB 1: ID CARD VERIFICATION                                   */}
        {/* ============================================================= */}
        {activeTab === 'id_card' && (
          <>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-2xl">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-400">
                  <ShieldCheck className="h-4 w-4" />
                  Official Registry Verification
                </div>
                <h1 className="mt-2 font-display text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
                  Verify Student &amp; Teacher ID Card
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Instantly check whether an EDU by DeenJourney Photo ID Card is currently{' '}
                  <strong className="text-slate-900 dark:text-slate-200">VALID</strong> or{' '}
                  <strong className="text-slate-900 dark:text-slate-200">INVALID</strong>. Cards are
                  automatically invalidated if a student or teacher is removed by their institution,
                  deactivates their account, or has their card revoked by Platform Admin.
                </p>
              </div>
              <IdCard className="hidden h-10 w-10 text-slate-300 sm:block dark:text-slate-700" />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                runIdVerification(idQuery);
              }}
              className="mt-6 flex flex-col gap-2.5 sm:flex-row"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={idQuery}
                  onChange={(e) => setIdQuery(e.target.value.toUpperCase())}
                  placeholder="Enter ID Card No. (EDU-STU-2026-0501) or Verification Code (IDV-STU501)"
                  aria-label="Official ID Card Number or Verification Code"
                  className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-4 font-mono text-sm uppercase tracking-wider text-slate-900 placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={idLoading}
                className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <BadgeCheck className="h-4 w-4" />
                {idLoading ? 'Verifying...' : 'Verify ID Card'}
              </button>
            </form>

            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Try demo IDs:</span>
              <button
                type="button"
                onClick={() => {
                  setIdQuery('EDU-STU-2026-0501');
                  runIdVerification('EDU-STU-2026-0501');
                }}
                className="font-mono font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                EDU-STU-2026-0501 (Student)
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => {
                  setIdQuery('EDU-TCH-2026-0101');
                  runIdVerification('EDU-TCH-2026-0101');
                }}
                className="font-mono font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                EDU-TCH-2026-0101 (Teacher)
              </button>
            </div>

            {idError && (
              <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">ID Card Not Found or Invalid</p>
                  <p className="mt-0.5">{idError}</p>
                </div>
              </div>
            )}
          </>
        )}

        {/* ============================================================= */}
        {/* TAB 2: CERTIFICATE VERIFICATION                               */}
        {/* ============================================================= */}
        {activeTab === 'certificate' && (
          <>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-2xl">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                  <Award className="h-4 w-4" />
                  Official Certificate Registry
                </div>
                <h1 className="mt-2 font-display text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
                  Verify Institution &amp; Academic Certificate
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Verify the authenticity and live status of an{' '}
                  <strong className="text-slate-900 dark:text-slate-200">
                    Official Founder Partner Certificate
                  </strong>{' '}
                  (issued to institutions) or a{' '}
                  <strong className="text-slate-900 dark:text-slate-200">
                    Student Academic Certificate
                  </strong>{' '}
                  using its Certificate Number or Verification Code.
                </p>
              </div>
              <Award className="hidden h-10 w-10 text-amber-500/60 sm:block dark:text-amber-400/50" />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                runCertVerification(certQuery);
              }}
              className="mt-6 flex flex-col gap-2.5 sm:flex-row"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={certQuery}
                  onChange={(e) => setCertQuery(e.target.value.toUpperCase())}
                  placeholder="Enter Certificate No. (EDU-CERT-2026-4102) or Verification Code (VRF-ALN26X)"
                  aria-label="Official Certificate Number or Verification Code"
                  className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-4 font-mono text-sm uppercase tracking-wider text-slate-900 placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={certLoading}
                className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <BadgeCheck className="h-4 w-4" />
                {certLoading ? 'Verifying...' : 'Verify Certificate'}
              </button>
            </form>

            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Try demo certificate:</span>
              <button
                type="button"
                onClick={() => {
                  setCertQuery('EDU-CERT-2026-4102');
                  runCertVerification('EDU-CERT-2026-4102');
                }}
                className="font-mono font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                EDU-CERT-2026-4102 (Al-Noor Demo Institution)
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => {
                  setCertQuery('VRF-ALN26X');
                  runCertVerification('VRF-ALN26X');
                }}
                className="font-mono font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                VRF-ALN26X (Verify Code)
              </button>
            </div>

            {certError && (
              <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">Certificate Not Found or Invalid</p>
                  <p className="mt-0.5">{certError}</p>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* ================================================================= */}
      {/* RESULT 1: LIVE ID CARD VERIFICATION                               */}
      {/* ================================================================= */}
      {activeTab === 'id_card' && idResult && idResult.card && (
        <div
          className={`rounded-2xl border p-6 sm:p-8 ${
            idResult.isValid
              ? 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-900/50 dark:bg-emerald-950/20'
              : 'border-red-200 bg-red-50/50 dark:border-red-900/50 dark:bg-red-950/20'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200/80 pb-5 dark:border-slate-800">
            <div className="flex items-start gap-3">
              {idResult.isValid ? (
                <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <ShieldAlert className="mt-0.5 h-7 w-7 shrink-0 text-red-600 dark:text-red-400" />
              )}
              <div>
                <p
                  className={`font-mono text-sm font-extrabold uppercase tracking-wider ${
                    idResult.isValid
                      ? 'text-emerald-800 dark:text-emerald-300'
                      : 'text-red-700 dark:text-red-300'
                  }`}
                >
                  {idResult.isValid
                    ? 'VALID & VERIFIED OFFICIAL ID CARD'
                    : 'INVALID / REVOKED ID CARD'}
                </p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {idResult.isValid
                    ? `This ${idResult.card.cardRole === 'teacher' ? 'Teacher' : 'Student'} Photo ID Card is active and officially registered with ${idResult.card.instituteName}.`
                    : idResult.invalidationReason ||
                      'This ID card is no longer valid for institutional identification.'}
                </p>
              </div>
            </div>
            <p className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
              Checked {formatDisplayDate(idResult.verifiedAt)}
            </p>
          </div>

          {!idResult.isValid && idResult.invalidationReason && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-300 bg-white px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <div>
                <p className="font-semibold">Invalidation Reason</p>
                <p className="mt-0.5">{idResult.invalidationReason}</p>
              </div>
            </div>
          )}

          <div className="mt-6 flex justify-center">
            <OfficialIdCardDocument card={idResult.card} />
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* RESULT 2: LIVE CERTIFICATE VERIFICATION                           */}
      {/* ================================================================= */}
      {activeTab === 'certificate' && certResult && certResult.found && (
        <div
          className={`rounded-2xl border p-6 sm:p-8 ${
            certResult.isValid
              ? 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-900/50 dark:bg-emerald-950/20'
              : 'border-red-200 bg-red-50/50 dark:border-red-900/50 dark:bg-red-950/20'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200/80 pb-5 dark:border-slate-800">
            <div className="flex items-start gap-3">
              {certResult.isValid ? (
                <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <ShieldAlert className="mt-0.5 h-7 w-7 shrink-0 text-red-600 dark:text-red-400" />
              )}
              <div>
                <p
                  className={`font-mono text-sm font-extrabold uppercase tracking-wider ${
                    certResult.isValid
                      ? 'text-emerald-800 dark:text-emerald-300'
                      : 'text-red-700 dark:text-red-300'
                  }`}
                >
                  {certResult.statusLabel}
                </p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {certResult.isValid
                    ? certResult.certificateKind === 'institution' &&
                      certResult.institutionCertificate
                      ? `Officially verified Partner Institution Certificate issued to ${certResult.institutionCertificate.instituteName} by ${certResult.institutionCertificate.issuedByName}.`
                      : certResult.studentCertificate
                      ? `Officially verified Academic Certificate awarded to ${certResult.studentCertificate.studentName} by ${certResult.studentCertificate.instituteName}.`
                      : 'Certificate verified in the official EDU by DeenJourney registry.'
                    : certResult.invalidationReason ||
                      'This certificate is no longer valid in the EDU by DeenJourney registry.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <p className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                Checked {formatDisplayDate(certResult.verifiedAt)}
              </p>
              <button
                type="button"
                onClick={handlePrintSheet}
                className="no-print inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <Printer className="h-3.5 w-3.5" />
                Print / Save PDF
              </button>
            </div>
          </div>

          {!certResult.isValid && certResult.invalidationReason && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-300 bg-white px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <div>
                <p className="font-semibold">Invalidation / Revocation Reason</p>
                <p className="mt-0.5">{certResult.invalidationReason}</p>
              </div>
            </div>
          )}

          {/* Direct Verification QR Code Generator Card (Verified Certificates) */}
          {certResult.isValid && (
            <div className="no-print mt-5">
              <CertificateQrCode
                code={
                  certResult.certificateKind === 'institution' && certResult.institutionCertificate
                    ? certResult.institutionCertificate.certNo
                    : certResult.studentCertificate?.verificationCode || ''
                }
                size={104}
                compact={false}
                showActions={true}
              />
            </div>
          )}

          {/* Official Printable Certificate Document */}
          <div id="official-credential-print-sheet" className="mt-6">
            {certResult.certificateKind === 'institution' && certResult.institutionCertificate && (
              <InstitutionCertificateDocument cert={certResult.institutionCertificate} />
            )}

            {certResult.certificateKind === 'student' && certResult.studentCertificate && (
              <div className="mx-auto w-full max-w-[780px] bg-white p-4 text-slate-900 shadow-sm print:p-0 print:shadow-none">
                <div className="border-[3px] border-slate-900 p-2">
                  <div className="border border-amber-600/80 px-6 py-8 sm:px-10 sm:py-10">
                    {!certResult.isValid && (
                      <div className="mb-4 border border-red-600 bg-red-50 px-3 py-1.5 text-center font-mono text-xs font-bold uppercase tracking-widest text-red-700">
                        ISSUING INSTITUTION SUSPENDED — INVALID CERTIFICATE
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
                      <div className="flex items-center gap-3">
                        <BrandLogo size="sm" />
                        <div className="border-l border-slate-200 pl-3">
                          <p className="font-display text-sm font-bold text-slate-900">
                            {BRAND_NAME}
                          </p>
                          <p className="text-[11px] text-slate-500">{BRAND_TAGLINE}</p>
                        </div>
                      </div>
                      <div className="text-left sm:text-right">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                          Verification Code
                        </p>
                        <p className="font-mono text-sm font-bold text-slate-900">
                          {certResult.studentCertificate.verificationCode}
                        </p>
                      </div>
                    </div>

                    <div className="mt-7 text-center">
                      <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-amber-700">
                        {certResult.studentCertificate.category}
                      </p>
                      <h2 className="mt-2 font-display text-2xl font-bold text-slate-900 sm:text-3xl">
                        {certResult.studentCertificate.title}
                      </h2>
                      <p className="mt-4 text-xs uppercase tracking-widest text-slate-500">
                        Proudly Awarded To
                      </p>
                      <p className="mt-2 font-display text-2xl font-extrabold text-blue-800 sm:text-3xl">
                        {certResult.studentCertificate.studentName}
                      </p>
                      {certResult.studentCertificate.description && (
                        <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-600">
                          {certResult.studentCertificate.description}
                        </p>
                      )}
                    </div>

                    <div className="mt-8 flex flex-wrap items-end justify-between gap-6 border-t border-slate-200 pt-5 text-xs">
                      <div className="space-y-2">
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                            Institution
                          </p>
                          <p className="mt-0.5 font-semibold text-slate-900">
                            {certResult.studentCertificate.instituteName}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                            Issued By
                          </p>
                          <p className="mt-0.5 font-semibold text-slate-900">
                            {certResult.studentCertificate.issuedByName}
                          </p>
                        </div>
                      </div>

                      <CertificateQrCode
                        code={certResult.studentCertificate.verificationCode}
                        size={76}
                        caption="Scan to Verify"
                      />

                      <div className="text-left sm:text-right">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Date Issued
                        </p>
                        <p className="mt-0.5 font-mono font-semibold text-slate-900">
                          {formatDisplayDate(certResult.studentCertificate.issuedAt)}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
