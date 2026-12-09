import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  FileSignature,
  IdCard,
  Printer,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, fileToBase64 } from '../../lib/api';
import { BrandLogo } from '../BrandLogo';

export interface AccountApprovalLetterStudioProps {
  initialName?: string;
  initialEmail?: string;
  initialPhone?: string;
  initialInstituteName?: string;
  initialInstituteId?: string | null;
  initialIdCardDataUrl?: string;
  initialIdCardFileName?: string;
  initialStatement?: string;
  initialReferenceNo?: string;
  onApplyPlainText?: (plainText: string) => void;
  onClose?: () => void;
  compactHeader?: boolean;
}

type AddresseeTarget = 'both' | 'institution' | 'founder';

function generateReferenceCode(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `DB-TAR-${y}${m}${d}-${rand}`;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatReadableDate(isoDate: string): string {
  if (!isoDate) {
    return new Date().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  }
  const parsed = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export const AccountApprovalLetterStudio: React.FC<AccountApprovalLetterStudioProps> = ({
  initialName = '',
  initialEmail = '',
  initialPhone = '',
  initialInstituteName = '',
  initialInstituteId = null,
  initialIdCardDataUrl = '',
  initialIdCardFileName = '',
  initialStatement = '',
  initialReferenceNo = '',
  onApplyPlainText,
  onClose,
  compactHeader = false,
}) => {
  const [teacherName, setTeacherName] = useState(initialName);
  const [teacherEmail, setTeacherEmail] = useState(initialEmail);
  const [teacherPhone, setTeacherPhone] = useState(initialPhone);
  const [employeeId, setEmployeeId] = useState('');
  const [department, setDepartment] = useState('Academic Faculty');
  const [designation, setDesignation] = useState('Teacher / Subject Instructor');
  const [instituteName, setInstituteName] = useState(initialInstituteName);
  const [recipientTitle, setRecipientTitle] = useState('The Principal / Institution Administrator');
  const [addresseeTarget, setAddresseeTarget] = useState<AddresseeTarget>('both');
  const [referenceNo, setReferenceNo] = useState(
    () => initialReferenceNo.trim() || generateReferenceCode()
  );
  const [requestDate, setRequestDate] = useState(() => getTodayIso());
  const [idProofType, setIdProofType] = useState('Official Institution Faculty ID Card');
  const [idProofNumber, setIdProofNumber] = useState('');
  const [idProofImage, setIdProofImage] = useState(
    initialIdCardDataUrl && initialIdCardDataUrl.startsWith('data:image/')
      ? initialIdCardDataUrl
      : ''
  );
  const [idProofFileName, setIdProofFileName] = useState(initialIdCardFileName);
  const [forceBlankPlaceholder, setForceBlankPlaceholder] = useState(false);
  const [customStatement, setCustomStatement] = useState(
    initialStatement ||
      'I formally request verification and approval of my EDU by DeenJourney Teacher account so that I may conduct interactive classes, manage student attendance and coursework, and verify student login requests in accordance with institutional policies.'
  );
  const [copied, setCopied] = useState(false);
  const [uploadError, setUploadError] = useState('');

  // Resolve institution name automatically if only instituteId is known
  useEffect(() => {
    if (instituteName.trim() || !initialInstituteId) return;
    apiFetch<{ institutes: { id: string; name: string }[] }>('/api/auth/approval-directory')
      .then((res) => {
        const match = (res.institutes || []).find((i) => i.id === initialInstituteId);
        if (match?.name) {
          setInstituteName(match.name);
        }
      })
      .catch(() => {});
  }, [initialInstituteId, instituteName]);

  const addresseeLines = useMemo(() => {
    const inst = instituteName.trim() || '[Institution Name]';
    if (addresseeTarget === 'institution') {
      return [recipientTitle.trim() || 'The Institution Administrator', inst];
    }
    if (addresseeTarget === 'founder') {
      return ['The Founder / Platform Administrator', 'EDU by DeenJourney Academic Governance', `Affiliated Institution: ${inst}`];
    }
    return [
      recipientTitle.trim() || 'The Principal / Institution Administrator',
      inst,
      'Forwarded for Stage 2 Final Approval to: The Founder / Platform Administrator, EDU by DeenJourney',
    ];
  }, [addresseeTarget, instituteName, recipientTitle]);

  const plainTextLetter = useMemo(() => {
    const displayName = teacherName.trim() || '[Teacher Full Name]';
    const displayEmail = teacherEmail.trim() || '[teacher@institution.edu]';
    const displayInst = instituteName.trim() || '[Institution Name]';
    const formattedDate = formatReadableDate(requestDate);

    return [
      'ACCOUNT APPROVAL REQUEST — FORMAL TEACHER APPLICATION',
      `Reference No.: ${referenceNo}`,
      `Date: ${formattedDate}`,
      '',
      'To:',
      ...addresseeLines,
      '',
      'Subject: Formal Request for Teacher Account Verification & Multi-Stage Login Approval',
      '',
      'Applicant Details:',
      `- Full Name: ${displayName}`,
      `- Official Email: ${displayEmail}`,
      teacherPhone.trim() ? `- Contact Phone: ${teacherPhone.trim()}` : null,
      `- Designation / Department: ${designation.trim() || 'Teacher'} (${department.trim() || 'General Faculty'})`,
      employeeId.trim() ? `- Faculty / Employee ID: ${employeeId.trim()}` : null,
      `- Affiliated Institution: ${displayInst}`,
      `- ID Proof Document: ${idProofType.trim() || 'Institution ID Card'}${idProofNumber.trim() ? ` (No.: ${idProofNumber.trim()})` : ''}`,
      '',
      'Respected Sir / Madam,',
      '',
      customStatement.trim(),
      '',
      'I confirm that the identity credentials and institutional affiliation stated above are accurate. I understand that my Teacher portal account requires Stage 1 approval from my Institution Administrator and Stage 2 final verification by the Founder (with my Institution approved) before full activation.',
      '',
      'Sincerely,',
      displayName,
      `${designation.trim() || 'Teacher'}, ${displayInst}`,
      `Email: ${displayEmail}`,
    ]
      .filter((line) => line !== null)
      .join('\n');
  }, [
    addresseeLines,
    customStatement,
    department,
    designation,
    employeeId,
    idProofNumber,
    idProofType,
    instituteName,
    referenceNo,
    requestDate,
    teacherEmail,
    teacherName,
    teacherPhone,
  ]);

  const handleUploadIdProof = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setUploadError('Please choose a PNG, JPG, or WEBP image to preview inside the printable document.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setUploadError('ID proof image must be 8 MB or smaller.');
      return;
    }
    setUploadError('');
    try {
      const b64 = await fileToBase64(file);
      setIdProofImage(b64);
      setIdProofFileName(file.name);
      setForceBlankPlaceholder(false);
    } catch {
      setUploadError('Unable to read the selected image file.');
    }
  };

  const handlePrint = () => {
    document.body.classList.add('printing-approval-letter');
    const cleanup = () => {
      document.body.classList.remove('printing-approval-letter');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    // Fallback cleanup in case afterprint does not fire in embedded preview
    setTimeout(cleanup, 1500);
  };

  const handleCopyText = () => {
    navigator.clipboard?.writeText(plainTextLetter).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const showEmbeddedIdImage = Boolean(idProofImage) && !forceBlankPlaceholder;

  return (
    <div className="space-y-5">
      {/* Studio Action Header (Hidden when printing) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h2 className={compactHeader ? 'text-base font-bold text-slate-900 dark:text-white' : 'text-lg font-bold text-slate-900 dark:text-white'}>
            Formal Account Approval Request
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Generate and print an official request letter addressed to your Institution Admin and Founder with your faculty details and ID proof section.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyText}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied Text' : 'Copy Text'}
          </button>
          {onApplyPlainText && (
            <button
              type="button"
              onClick={() => onApplyPlainText(plainTextLetter)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300"
            >
              <FileSignature className="h-3.5 w-3.5" />
              Use in Registration Form
            </button>
          )}
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Document
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close document generator"
              className="rounded-lg border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Two-Zone Studio: Left Controls + Right Printable A4 Sheet */}
      <div className="grid gap-6 xl:grid-cols-12 items-start">
        {/* Left Zone: Editable Fields */}
        <div className="no-print space-y-5 rounded-xl border border-slate-200 bg-white p-5 xl:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <p className="text-xs font-semibold text-slate-900 dark:text-white">Addressed To</p>
            <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {(
                [
                  { id: 'both', label: 'Inst. & Founder' },
                  { id: 'institution', label: 'Institution' },
                  { id: 'founder', label: 'Founder' },
                ] as { id: AddresseeTarget; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAddresseeTarget(opt.id)}
                  className={`rounded-md px-2 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                    addresseeTarget === opt.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Teacher Full Name
              </label>
              <input
                type="text"
                value={teacherName}
                onChange={(e) => setTeacherName(e.target.value)}
                placeholder="Dr. / Prof. Full Name"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Official Email
              </label>
              <input
                type="email"
                value={teacherEmail}
                onChange={(e) => setTeacherEmail(e.target.value)}
                placeholder="teacher@institution.edu"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Institution Name
              </label>
              <input
                type="text"
                value={instituteName}
                onChange={(e) => setInstituteName(e.target.value)}
                placeholder="School / College / Academy"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Recipient Title
              </label>
              <input
                type="text"
                value={recipientTitle}
                onChange={(e) => setRecipientTitle(e.target.value)}
                placeholder="The Principal / Institution Admin"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Designation
              </label>
              <input
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="Senior Mathematics Teacher"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Department / Subject
              </label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="Mathematics & Sciences"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Faculty / Employee ID
              </label>
              <input
                type="text"
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                placeholder="e.g. FAC-2026-042"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Phone Number
              </label>
              <input
                type="tel"
                value={teacherPhone}
                onChange={(e) => setTeacherPhone(e.target.value)}
                placeholder="+91 / Contact number"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Request Date
              </label>
              <input
                type="date"
                value={requestDate}
                onChange={(e) => setRequestDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Reference No.
              </label>
              <div className="mt-1 flex gap-1.5">
                <input
                  type="text"
                  value={referenceNo}
                  onChange={(e) => setReferenceNo(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => setReferenceNo(generateReferenceCode())}
                  title="Generate new reference number"
                  className="shrink-0 rounded-lg border border-slate-300 px-2.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* ID Proof Section Config */}
          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                <IdCard className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                ID Proof Section
              </p>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={forceBlankPlaceholder}
                  onChange={(e) => setForceBlankPlaceholder(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 accent-blue-600"
                />
                Print blank placeholder
              </label>
            </div>
            <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  ID Document Type
                </label>
                <input
                  type="text"
                  value={idProofType}
                  onChange={(e) => setIdProofType(e.target.value)}
                  placeholder="Institution ID Card"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  ID Card / Proof No.
                </label>
                <input
                  type="text"
                  value={idProofNumber}
                  onChange={(e) => setIdProofNumber(e.target.value)}
                  placeholder="Optional ID number"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            {uploadError && (
              <p className="mt-2 text-xs text-red-600 dark:text-red-400">{uploadError}</p>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
                <Upload className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>{idProofImage ? 'Replace ID Image' : 'Embed ID Proof Image (Optional)'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadIdProof}
                  className="hidden"
                />
              </label>
              {idProofImage && (
                <button
                  type="button"
                  onClick={() => {
                    setIdProofImage('');
                    setIdProofFileName('');
                  }}
                  className="text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400"
                >
                  Clear image
                </button>
              )}
            </div>
          </div>

          {/* Statement / Purpose */}
          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Formal Request Statement
            </label>
            <textarea
              rows={4}
              value={customStatement}
              onChange={(e) => setCustomStatement(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        </div>

        {/* Right Zone: Crisp Printable Formal A4 Stationery Preview */}
        <div className="xl:col-span-7">
          <div className="no-print mb-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Print Preview · A4 Formal Document</span>
            <span className="font-mono tabular-nums">{referenceNo}</span>
          </div>

          <article
            id="teacher-approval-request-sheet"
            aria-label="Account Approval Request Document"
            className="approval-print-sheet mx-auto w-full max-w-[794px] rounded-xl border border-slate-300 bg-white p-7 text-slate-950 shadow-sm sm:p-10 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none"
          >
            {/* Letterhead */}
            <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-4">
              <div>
                <BrandLogo size="sm" />
                <p className="mt-2 text-xs font-semibold tracking-wide text-slate-600">
                  EDU by DeenJourney · Academic Governance &amp; Identity Verification
                </p>
                <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-950">
                  Account Approval Request
                </h1>
                <p className="mt-0.5 text-xs text-slate-600">
                  Formal Faculty Login Authorization · Multi-Stage Verification Record
                </p>
              </div>
              <div className="text-right text-xs text-slate-700">
                <p className="font-mono font-semibold tabular-nums text-slate-950">
                  Ref: {referenceNo || 'DB-TAR-DRAFT'}
                </p>
                <p className="mt-1 tabular-nums">
                  Date: {formatReadableDate(requestDate)}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Workflow: Institution &rarr; Founder
                </p>
              </div>
            </header>

            {/* Addressee Block */}
            <section className="mt-6 text-sm leading-relaxed text-slate-900">
              <p className="text-xs font-semibold text-slate-500">To,</p>
              <div className="mt-1 space-y-0.5">
                {addresseeLines.map((line, idx) => (
                  <p
                    key={idx}
                    className={
                      idx === 0
                        ? 'font-semibold text-slate-950'
                        : idx === addresseeLines.length - 1 && addresseeTarget === 'both'
                        ? 'pt-1 text-xs text-slate-700'
                        : 'text-slate-800'
                    }
                  >
                    {line}
                  </p>
                ))}
              </div>
              <p className="mt-4 text-sm font-semibold text-slate-950">
                Subject: Formal Request for Teacher Account Verification and Login Activation
              </p>
            </section>

            {/* Applicant & Institutional Details Table */}
            <section className="mt-5">
              <h2 className="text-xs font-semibold text-slate-600">
                1. Applicant &amp; Faculty Details
              </h2>
              <div className="mt-2 overflow-hidden rounded-md border border-slate-300">
                <table className="w-full border-collapse text-left text-xs">
                  <tbody>
                    <tr className="border-b border-slate-200">
                      <th className="w-36 bg-slate-50 px-3 py-2 font-semibold text-slate-700">
                        Full Name
                      </th>
                      <td className="px-3 py-2 font-medium text-slate-950">
                        {teacherName.trim() || '________________________________'}
                      </td>
                      <th className="w-36 border-l border-slate-200 bg-slate-50 px-3 py-2 font-semibold text-slate-700">
                        Requested Role
                      </th>
                      <td className="px-3 py-2 text-slate-900">Teacher Portal</td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <th className="bg-slate-50 px-3 py-2 font-semibold text-slate-700">
                        Official Email
                      </th>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-950">
                        {teacherEmail.trim() || '________________________________'}
                      </td>
                      <th className="border-l border-slate-200 bg-slate-50 px-3 py-2 font-semibold text-slate-700">
                        Contact Phone
                      </th>
                      <td className="px-3 py-2 tabular-nums text-slate-900">
                        {teacherPhone.trim() || 'Not provided'}
                      </td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <th className="bg-slate-50 px-3 py-2 font-semibold text-slate-700">
                        Institution
                      </th>
                      <td className="px-3 py-2 font-medium text-slate-950">
                        {instituteName.trim() || '________________________________'}
                      </td>
                      <th className="border-l border-slate-200 bg-slate-50 px-3 py-2 font-semibold text-slate-700">
                        Faculty / Emp. ID
                      </th>
                      <td className="px-3 py-2 font-mono text-[11px] tabular-nums text-slate-900">
                        {employeeId.trim() || 'Pending assignment'}
                      </td>
                    </tr>
                    <tr>
                      <th className="bg-slate-50 px-3 py-2 font-semibold text-slate-700">
                        Designation
                      </th>
                      <td className="px-3 py-2 text-slate-900">
                        {designation.trim() || 'Teacher'}
                      </td>
                      <th className="border-l border-slate-200 bg-slate-50 px-3 py-2 font-semibold text-slate-700">
                        Department
                      </th>
                      <td className="px-3 py-2 text-slate-900">
                        {department.trim() || 'Academic Faculty'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            {/* Formal Request Body */}
            <section className="mt-5 space-y-2.5 text-[13px] leading-relaxed text-slate-900">
              <p>Respected Sir / Madam,</p>
              <p className="whitespace-pre-line">{customStatement}</p>
              <p>
                I hereby declare that the details above and the accompanying identity proof are true
                and authentic. I acknowledge that full activation of my Teacher account requires
                Stage 1 verification by my Institution Administrator followed by Stage 2 final
                approval from the Platform Founder (contingent upon active institutional approval).
              </p>
            </section>

            {/* Identity Proof Box (Embedded Image or Formal Printable Placeholder) */}
            <section className="mt-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-xs font-semibold text-slate-600">
                  2. Identity Proof Verification ({idProofType.trim() || 'Institution ID Card'})
                </h2>
                <span className="font-mono text-[11px] tabular-nums text-slate-600">
                  ID No.: {idProofNumber.trim() || '________________________'}
                </span>
              </div>

              <div className="mt-2 rounded-lg border-2 border-dashed border-slate-400 bg-slate-50/60 p-4 print:bg-white">
                {showEmbeddedIdImage ? (
                  <div className="flex flex-col items-center justify-center gap-2">
                    <img
                      src={idProofImage}
                      alt="Teacher Institution ID Proof"
                      referrerPolicy="no-referrer"
                      className="max-h-48 w-auto rounded border border-slate-300 object-contain bg-white"
                    />
                    <p className="text-[11px] text-slate-600">
                      Attached Digital ID Proof{idProofFileName ? ` · ${idProofFileName}` : ''} · Verify against original institution record
                    </p>
                  </div>
                ) : (
                  <div className="relative flex min-h-[156px] flex-col items-center justify-center px-6 py-5 text-center">
                    {/* Corner alignment brackets for physical photocopy placement */}
                    <span className="pointer-events-none absolute left-2 top-2 h-4 w-4 border-l-2 border-t-2 border-slate-500" />
                    <span className="pointer-events-none absolute right-2 top-2 h-4 w-4 border-r-2 border-t-2 border-slate-500" />
                    <span className="pointer-events-none absolute bottom-2 left-2 h-4 w-4 border-b-2 border-l-2 border-slate-500" />
                    <span className="pointer-events-none absolute bottom-2 right-2 h-4 w-4 border-b-2 border-r-2 border-slate-500" />

                    <IdCard className="h-7 w-7 text-slate-400" />
                    <p className="mt-2 text-xs font-semibold text-slate-800">
                      ID Proof Placeholder — Affix Photocopy of Institution ID Card / Official Photo ID
                    </p>
                    <p className="mt-1 max-w-md text-[11px] leading-relaxed text-slate-600">
                      Paste or staple a clear copy of your official Institution Faculty ID Card (standard 85.6 mm × 54 mm) within this boundary. Institution Admin should sign or stamp across the lower edge to attest identity.
                    </p>
                  </div>
                )}
              </div>
            </section>

            {/* Multi-Stage Signatures & Official Verification Footer */}
            <section className="mt-7 border-t border-slate-300 pt-5">
              <h2 className="text-xs font-semibold text-slate-600">
                3. Applicant Declaration &amp; Multi-Stage Official Sign-Off
              </h2>
              <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-3 print:grid-cols-3">
                {/* Applicant */}
                <div className="flex flex-col justify-between rounded-md border border-slate-200 p-3">
                  <p className="text-[11px] font-semibold text-slate-800">
                    Applicant (Teacher)
                  </p>
                  <div className="mt-9 border-t border-slate-400 pt-1.5 text-[11px] text-slate-700">
                    <p className="font-medium text-slate-950">
                      {teacherName.trim() || 'Signature'}
                    </p>
                    <p className="mt-0.5 tabular-nums text-slate-500">
                      Date: {formatReadableDate(requestDate)}
                    </p>
                  </div>
                </div>

                {/* Stage 1 Institution Admin */}
                <div className="flex flex-col justify-between rounded-md border border-slate-200 p-3">
                  <div>
                    <p className="text-[11px] font-semibold text-slate-800">
                      Stage 1 · Institution Admin
                    </p>
                    <p className="mt-1 text-[10px] text-slate-600">
                      [ &nbsp; ] Approved &nbsp;&nbsp; [ &nbsp; ] Rejected
                    </p>
                  </div>
                  <div className="mt-7 border-t border-slate-400 pt-1.5 text-[11px] text-slate-700">
                    <p className="font-medium text-slate-950">Signature &amp; Seal</p>
                    <p className="mt-0.5 text-slate-500">Date: ____ / ____ / 20____</p>
                  </div>
                </div>

                {/* Stage 2 Founder */}
                <div className="flex flex-col justify-between rounded-md border border-slate-200 p-3">
                  <div>
                    <p className="text-[11px] font-semibold text-slate-800">
                      Stage 2 · Founder / Admin
                    </p>
                    <p className="mt-1 text-[10px] text-slate-600">
                      [ &nbsp; ] Approved &nbsp;&nbsp; [ &nbsp; ] Rejected
                    </p>
                  </div>
                  <div className="mt-7 border-t border-slate-400 pt-1.5 text-[11px] text-slate-700">
                    <p className="font-medium text-slate-950">Final Authorization</p>
                    <p className="mt-0.5 text-slate-500">Date: ____ / ____ / 20____</p>
                  </div>
                </div>
              </div>
            </section>

            {/* Quiet Document Footer */}
            <footer className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-[10px] text-slate-500">
              <span>EDU by DeenJourney Teacher Verification Form · Retain signed copy for institutional records</span>
              <span className="font-mono tabular-nums">{referenceNo}</span>
            </footer>
          </article>
        </div>
      </div>
    </div>
  );
};
