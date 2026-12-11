import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useEscapeKey } from '../../lib/keyboardShortcuts';
import { CertificateQrCode, generateCertificateQrDataUrl } from './CertificateQrCode';
import type { UserRole } from '../../types';

interface ReportCardData {
  generatedAt: number;
  institute: { name: string; address: string; phone: string };
  student: { uid: string; name: string; email: string };
  attendance: { totalSessions: number; presentSessions: number; percentage: number | null };
  overall: { percentage: number | null; grade: string; totalAssessments: number };
  subjects: {
    subject: string;
    earned: number;
    max: number;
    percentage: number;
    grade: string;
    assessments: number;
  }[];
  gradedSheets: {
    examTitle: string;
    subject: string;
    awardedMarks: number;
    totalMarks: number;
    feedback: string;
    createdAt: number;
  }[];
  strengths: string[];
  focusAreas: string[];
  evidenceSummary: string;
}

interface CertificateItem {
  id: string;
  studentUid: string | null;
  studentName: string;
  title: string;
  category: string;
  description: string;
  issuedByName: string;
  verificationCode: string;
  issuedAt: number;
}

interface ReportCardsCertificatesPanelProps {
  role: UserRole;
  currentStudentUid?: string;
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

async function renderCertificateToDataUrl(cert: CertificateItem): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 1130;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Clean paper background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Outer navy border + inner double trim
  ctx.strokeStyle = '#1E3A8A';
  ctx.lineWidth = 14;
  ctx.strokeRect(42, 42, canvas.width - 84, canvas.height - 84);

  ctx.strokeStyle = '#1D4ED8';
  ctx.lineWidth = 3;
  ctx.strokeRect(64, 64, canvas.width - 128, canvas.height - 128);

  // Subtle corner accents
  ctx.strokeStyle = '#D97706';
  ctx.lineWidth = 2;
  ctx.strokeRect(76, 76, canvas.width - 152, canvas.height - 152);

  // Top award medallion
  const cx = canvas.width / 2;
  ctx.beginPath();
  ctx.arc(cx, 175, 50, 0, Math.PI * 2);
  ctx.fillStyle = '#EFF6FF';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#1D4ED8';
  ctx.stroke();

  ctx.fillStyle = '#1D4ED8';
  ctx.font = 'bold 38px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★', cx, 177);

  // Category subtitle
  ctx.fillStyle = '#1D4ED8';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(`CERTIFICATE OF ${cert.category.toUpperCase()}`, cx, 268);

  // Certificate title
  ctx.fillStyle = '#0F172A';
  ctx.font = '800 48px Georgia, serif';
  const titleLines = wrapCanvasText(ctx, cert.title, 1260).slice(0, 2);
  let y = 345;
  for (const line of titleLines) {
    ctx.fillText(line, cx, y);
    y += 58;
  }

  // Presented to label
  ctx.fillStyle = '#64748B';
  ctx.font = '400 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('This certificate is proudly presented to', cx, y + 34);

  // Student Name
  ctx.fillStyle = '#1E40AF';
  ctx.font = '800 62px Georgia, serif';
  ctx.fillText(cert.studentName, cx, y + 114);

  // Decorative divider under student name
  ctx.beginPath();
  ctx.moveTo(cx - 260, y + 156);
  ctx.lineTo(cx + 260, y + 156);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Citation text
  ctx.fillStyle = '#334155';
  ctx.font = '400 26px system-ui, -apple-system, sans-serif';
  const descLines = wrapCanvasText(ctx, cert.description, 1140).slice(0, 4);
  let descY = y + 212;
  for (const line of descLines) {
    ctx.fillText(line, cx, descY);
    descY += 38;
  }

  // Footer rule
  const footerY = 935;
  ctx.beginPath();
  ctx.moveTo(130, footerY - 35);
  ctx.lineTo(canvas.width - 130, footerY - 35);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Left: Authorized Educator
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(cert.issuedByName, 140, footerY + 10);
  ctx.fillStyle = '#64748B';
  ctx.font = '400 19px system-ui, -apple-system, sans-serif';
  ctx.fillText('Authorized Educator · EDU by DeenJourney', 140, footerY + 44);

  // Center: Scannable QR Code + Verification ID
  try {
    const qrDataUrl = await generateCertificateQrDataUrl(cert.verificationCode, 220);
    const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = qrDataUrl;
    });
    const qrSize = 116;
    const qrX = cx - qrSize / 2;
    const qrY = footerY - 22;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(qrX - 6, qrY - 6, qrSize + 12, qrSize + 12);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.strokeRect(qrX - 6, qrY - 6, qrSize + 12, qrSize + 12);
    ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#047857';
    ctx.font = '700 17px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`SCAN TO VERIFY · ${cert.verificationCode}`, cx, qrY + qrSize + 24);
  } catch {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#047857';
    ctx.font = '700 22px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`Verified ID: ${cert.verificationCode}`, cx, footerY + 26);
  }

  // Right: Issue Date
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(new Date(cert.issuedAt).toLocaleDateString(), canvas.width - 140, footerY + 10);
  ctx.fillStyle = '#64748B';
  ctx.font = '400 19px system-ui, -apple-system, sans-serif';
  ctx.fillText('Date of Issue', canvas.width - 140, footerY + 44);

  return canvas.toDataURL('image/png');
}

function printHtmlViaHiddenIframe(html: string): boolean {
  try {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '1px';
    iframe.style.height = '1px';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      iframe.remove();
      return false;
    }
    doc.open();
    doc.write(html);
    doc.close();

    const triggerPrint = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        window.setTimeout(() => iframe.remove(), 1500);
      }
    };

    const img = doc.querySelector('img');
    if (img && !img.complete) {
      img.onload = () => window.setTimeout(triggerPrint, 80);
      img.onerror = () => window.setTimeout(triggerPrint, 80);
    } else {
      window.setTimeout(triggerPrint, 120);
    }
    return true;
  } catch {
    return false;
  }
}

export const ReportCardsCertificatesPanel: React.FC<ReportCardsCertificatesPanelProps> = ({
  role,
  currentStudentUid,
}) => {
  const canIssue = role === 'founder' || role === 'institute' || role === 'teacher';
  const [subTab, setSubTab] = useState<'report_card' | 'certificates'>('report_card');
  const [students, setStudents] = useState<{ uid: string; name: string; email: string }[]>([]);
  const [selectedStudentUid, setSelectedStudentUid] = useState(currentStudentUid || '');
  const [reportCard, setReportCard] = useState<ReportCardData | null>(null);
  const [certificates, setCertificates] = useState<CertificateItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Issue certificate modal
  const [showIssueCert, setShowIssueCert] = useState(false);
  const [certStudentUid, setCertStudentUid] = useState('');
  const [certStudentName, setCertStudentName] = useState('');
  const [certTitle, setCertTitle] = useState('Excellence in Mathematics & Problem Solving');
  const [certCategory, setCertCategory] = useState('Course Completion');
  const [certDesc, setCertDesc] = useState(
    'Awarded for consistent academic excellence, live class participation, and mastery of course modules.'
  );
  const [issuing, setIssuing] = useState(false);
  const [previewCert, setPreviewCert] = useState<CertificateItem | null>(null);
  useEscapeKey(Boolean(previewCert), () => setPreviewCert(null));

  const loadDirectoryAndCerts = useCallback(async () => {
    try {
      const [dirRes, certRes] = await Promise.all([
        apiFetch<{ students: { uid: string; name: string; email: string }[] }>('/api/suite/directory'),
        apiFetch<{ certificates: CertificateItem[] }>('/api/suite/certificates'),
      ]);
      setStudents(dirRes.students || []);
      setCertificates(certRes.certificates || []);
      if (!selectedStudentUid) {
        if (currentStudentUid) setSelectedStudentUid(currentStudentUid);
        else if (dirRes.students?.length > 0) setSelectedStudentUid(dirRes.students[0].uid);
      }
    } catch (err: any) {
      setError(err?.message || 'Could not load students & certificates.');
    }
  }, [currentStudentUid, selectedStudentUid]);

  useEffect(() => {
    loadDirectoryAndCerts();
  }, [loadDirectoryAndCerts]);

  const loadReportCard = useCallback(async (uid: string) => {
    if (!uid) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<ReportCardData>(`/api/suite/report-card/${uid}`);
      setReportCard(res);
    } catch (err: any) {
      setError(err?.message || 'Could not load report card.');
      setReportCard(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedStudentUid) {
      loadReportCard(selectedStudentUid);
    }
  }, [selectedStudentUid, loadReportCard]);

  const handleIssueCert = async (e: React.FormEvent) => {
    e.preventDefault();
    setIssuing(true);
    setError('');
    try {
      const res = await apiFetch<{ verificationCode: string }>('/api/suite/certificates', {
        method: 'POST',
        body: JSON.stringify({
          studentUid: certStudentUid || undefined,
          studentName: certStudentName.trim(),
          title: certTitle.trim(),
          category: certCategory,
          description: certDesc.trim(),
        }),
      });
      setShowIssueCert(false);
      setToast(`Certificate issued! Verification ID: ${res.verificationCode}`);
      setTimeout(() => setToast(''), 4000);
      await loadDirectoryAndCerts();
    } catch (err: any) {
      setError(err?.message || 'Failed to issue certificate.');
    } finally {
      setIssuing(false);
    }
  };

  const handleDownloadCertificatePng = async (cert: CertificateItem) => {
    const dataUrl = await renderCertificateToDataUrl(cert);
    if (!dataUrl) {
      setError('Could not render certificate image.');
      return;
    }
    const safeSlug = `${cert.studentName}-${cert.verificationCode}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `edu-by-deenjourney-certificate-${safeSlug || 'award'}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setToast('Certificate PNG with Verification QR Code downloaded!');
    setTimeout(() => setToast(''), 4000);
  };

  const handlePrintCertificate = async (cert: CertificateItem) => {
    const dataUrl = await renderCertificateToDataUrl(cert);
    if (!dataUrl) {
      setError('Could not prepare certificate for printing.');
      return;
    }
    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(cert.title)} - ${escapeHtml(cert.studentName)}</title>
  <style>
    @page { size: A4 landscape; margin: 8mm; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #ffffff; display: flex; align-items: center; justify-content: center; }
    img { max-width: 100%; max-height: 100%; width: auto; height: auto; display: block; object-fit: contain; }
  </style>
</head>
<body>
  <img src="${dataUrl}" alt="${escapeHtml(cert.title)}" />
</body>
</html>`;
    const ok = printHtmlViaHiddenIframe(html);
    if (!ok) {
      setToast('Print dialog was blocked by browser preview. Use "Download PNG" to save and print.');
      setTimeout(() => setToast(''), 5000);
    }
  };

  const handlePrintReportCard = (rc: ReportCardData) => {
    const rowsHtml = rc.subjects
      .map(
        (sub) => `<tr>
          <td>${escapeHtml(sub.subject)}</td>
          <td>${sub.assessments}</td>
          <td>${sub.earned} / ${sub.max}</td>
          <td><strong>${sub.percentage}%</strong></td>
          <td><strong>${escapeHtml(sub.grade)}</strong></td>
        </tr>`
      )
      .join('');
    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Report Card - ${escapeHtml(rc.student.name)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; }
    .header { display: flex; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 18px; }
    .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 18px; }
    .kpi { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; }
    .kpi-val { font-size: 24px; font-weight: 800; color: #1d4ed8; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 13px; }
    th, td { border: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; }
    th { background: #f1f5f9; }
    .footer { margin-top: 20px; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 10px; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1.5px;color:#1d4ed8;">Official Academic Term Report Card</div>
      <h1 style="margin:4px 0 2px;font-size:22px;">${escapeHtml(rc.institute.name)}</h1>
      ${rc.institute.address ? `<div style="font-size:12px;color:#64748b;">${escapeHtml(rc.institute.address)}</div>` : ''}
    </div>
    <div style="text-align:right;">
      <div style="font-weight:700;font-size:15px;">${escapeHtml(rc.student.name)}</div>
      <div style="font-size:12px;color:#64748b;">${escapeHtml(rc.student.email)}</div>
      <div style="font-size:11px;color:#94a3b8;margin-top:4px;">Issued ${escapeHtml(new Date(rc.generatedAt).toLocaleDateString())}</div>
    </div>
  </div>
  <div class="kpis">
    <div class="kpi"><div style="font-size:12px;color:#64748b;">Overall Grade</div><div class="kpi-val">${escapeHtml(rc.overall.grade)}${rc.overall.percentage !== null ? ` (${rc.overall.percentage}%)` : ''}</div></div>
    <div class="kpi"><div style="font-size:12px;color:#64748b;">Attendance Rate</div><div class="kpi-val" style="color:#059669;">${rc.attendance.percentage !== null ? `${rc.attendance.percentage}%` : 'N/A'}</div></div>
    <div class="kpi"><div style="font-size:12px;color:#64748b;">Verified Assessments</div><div class="kpi-val" style="color:#0f172a;">${rc.overall.totalAssessments}</div></div>
  </div>
  <h3 style="font-size:13px;text-transform:uppercase;color:#475569;margin-bottom:6px;">Subject-Wise Performance</h3>
  ${rowsHtml ? `<table><thead><tr><th>Subject</th><th>Assessments</th><th>Score</th><th>Percentage</th><th>Grade</th></tr></thead><tbody>${rowsHtml}</tbody></table>` : '<p style="font-size:13px;color:#64748b;">No graded assessments published yet.</p>'}
  <div class="footer">Evidence Basis: ${escapeHtml(rc.evidenceSummary)}</div>
</body>
</html>`;
    const ok = printHtmlViaHiddenIframe(html);
    if (!ok) {
      setToast('Print dialog was blocked by browser preview.');
      setTimeout(() => setToast(''), 4000);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-400">
            <Award className="h-4 w-4" />
            Automated Report Cards &amp; Certificates
          </div>
          <h2 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
            Term Report Cards &amp; Verified Completion Certificates
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setSubTab('report_card')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
              subTab === 'report_card'
                ? 'bg-blue-600 text-white'
                : 'border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Report Cards
          </button>
          <button
            onClick={() => setSubTab('certificates')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
              subTab === 'certificates'
                ? 'bg-blue-600 text-white'
                : 'border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            <Award className="h-3.5 w-3.5" />
            Certificates ({certificates.length})
          </button>
        </div>
      </div>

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

      {/* REPORT CARD TAB */}
      {subTab === 'report_card' && (
        <div className="space-y-4">
          {canIssue && students.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Student:</label>
                <select
                  value={selectedStudentUid}
                  onChange={(e) => setSelectedStudentUid(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
                >
                  {students.map((s) => (
                    <option key={s.uid} value={s.uid}>
                      {s.name} ({s.email})
                    </option>
                  ))}
                </select>
              </div>
              {reportCard && (
                <button
                  type="button"
                  onClick={() => handlePrintReportCard(reportCard)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600"
                >
                  <Printer className="h-3.5 w-3.5" /> Print / Export PDF Report Card
                </button>
              )}
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-12 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              <Loader2 className="h-4 w-4 animate-spin" /> Compiling verified academic report card...
            </div>
          ) : !reportCard ? (
            <div className="rounded-xl border border-slate-200 bg-white py-12 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              Select a student to view their live academic Term Report Card.
            </div>
          ) : (
            <div className="rounded-2xl border-2 border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900">
              {/* Institute Letterhead */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-4 dark:border-slate-700">
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-blue-700 dark:text-blue-400">
                    Official Academic Term Report Card
                  </p>
                  <h3 className="mt-1 font-display text-2xl font-extrabold text-slate-900 dark:text-white">
                    {reportCard.institute.name}
                  </h3>
                  {reportCard.institute.address && (
                    <p className="text-xs text-slate-500">{reportCard.institute.address}</p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{reportCard.student.name}</p>
                  <p className="text-xs text-slate-500">{reportCard.student.email}</p>
                  <p className="mt-1 font-mono text-[11px] text-slate-400">
                    Issued {new Date(reportCard.generatedAt).toLocaleDateString()}
                  </p>
                </div>
              </div>

              {/* KPI Strip */}
              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
                  <p className="text-xs font-medium text-slate-500">Overall Grade</p>
                  <p className="mt-1 font-display text-3xl font-extrabold text-blue-700 dark:text-blue-400">
                    {reportCard.overall.grade}
                    {reportCard.overall.percentage !== null && (
                      <span className="ml-2 text-base font-semibold text-slate-600 dark:text-slate-300">
                        ({reportCard.overall.percentage}%)
                      </span>
                    )}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
                  <p className="text-xs font-medium text-slate-500">Attendance Rate</p>
                  <p className="mt-1 font-display text-3xl font-extrabold text-emerald-600">
                    {reportCard.attendance.percentage !== null ? `${reportCard.attendance.percentage}%` : 'N/A'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {reportCard.attendance.presentSessions}/{reportCard.attendance.totalSessions} classes
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
                  <p className="text-xs font-medium text-slate-500">Verified Assessments</p>
                  <p className="mt-1 font-display text-3xl font-extrabold text-slate-900 dark:text-white">
                    {reportCard.overall.totalAssessments}
                  </p>
                </div>
              </div>

              {/* Subject-wise Marks Table */}
              <div className="mt-6">
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                  Subject-Wise Performance
                </h4>
                {reportCard.subjects.length === 0 ? (
                  <p className="rounded-lg border border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-800">
                    No graded homework, exams, or answer sheets published yet for this student.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        <tr>
                          <th className="px-4 py-2.5">Subject</th>
                          <th className="px-4 py-2.5">Assessments</th>
                          <th className="px-4 py-2.5">Score</th>
                          <th className="px-4 py-2.5">Percentage</th>
                          <th className="px-4 py-2.5">Grade</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {reportCard.subjects.map((sub) => (
                          <tr key={sub.subject}>
                            <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">{sub.subject}</td>
                            <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{sub.assessments}</td>
                            <td className="px-4 py-2.5 font-mono">{sub.earned} / {sub.max}</td>
                            <td className="px-4 py-2.5 font-mono font-bold text-blue-700 dark:text-blue-400">{sub.percentage}%</td>
                            <td className="px-4 py-2.5 font-bold">{sub.grade}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Strengths & Focus Areas */}
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
                  <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">Strong Subjects (75%+)</p>
                  <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                    {reportCard.strengths.length > 0 ? reportCard.strengths.join(', ') : 'Awaiting more graded evidence.'}
                  </p>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-900/50 dark:bg-amber-950/20">
                  <p className="text-xs font-bold text-amber-800 dark:text-amber-300">Recommended Focus (&lt;65%)</p>
                  <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                    {reportCard.focusAreas.length > 0 ? reportCard.focusAreas.join(', ') : 'All evaluated subjects are on track.'}
                  </p>
                </div>
              </div>

              <p className="mt-5 border-t border-slate-100 pt-3 text-[11px] text-slate-400 dark:border-slate-800">
                Evidence Basis: {reportCard.evidenceSummary}
              </p>
            </div>
          )}
        </div>
      )}

      {/* CERTIFICATES TAB */}
      {subTab === 'certificates' && (
        <div className="space-y-4">
          {canIssue && (
            <div className="flex justify-end">
              <button
                onClick={() => setShowIssueCert((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" /> Issue New Certificate
              </button>
            </div>
          )}

          {showIssueCert && canIssue && (
            <form
              onSubmit={handleIssueCert}
              className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-5 dark:border-blue-900/50 dark:bg-blue-950/20"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-slate-900 dark:text-white">Issue Achievement / Completion Certificate</h3>
                <button type="button" onClick={() => setShowIssueCert(false)}><X className="h-4 w-4" /></button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Select Student</label>
                  <select
                    value={certStudentUid}
                    onChange={(e) => {
                      setCertStudentUid(e.target.value);
                      const st = students.find((s) => s.uid === e.target.value);
                      if (st) setCertStudentName(st.name);
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">-- Choose student --</option>
                    {students.map((s) => (
                      <option key={s.uid} value={s.uid}>{s.name} ({s.email})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Recipient Name *</label>
                  <input
                    required
                    value={certStudentName}
                    onChange={(e) => setCertStudentName(e.target.value)}
                    placeholder="Student Full Name"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Certificate Title *</label>
                  <input
                    required
                    value={certTitle}
                    onChange={(e) => setCertTitle(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Category</label>
                  <select
                    value={certCategory}
                    onChange={(e) => setCertCategory(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option>Course Completion</option>
                    <option>Live Learning Arena Winner</option>
                    <option>Top Attendance Award</option>
                    <option>Academic Excellence</option>
                    <option>Science Lab Innovator</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Citation Text</label>
                  <textarea
                    rows={2}
                    value={certDesc}
                    onChange={(e) => setCertDesc(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowIssueCert(false)} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold">Cancel</button>
                <button
                  type="submit"
                  disabled={issuing}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  {issuing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Issue Certificate
                </button>
              </div>
            </form>
          )}

          {certificates.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white py-12 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              No certificates issued yet.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {certificates.map((cert) => (
                <div
                  key={cert.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                      {cert.category}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">{cert.verificationCode}</span>
                  </div>
                  <h4 className="mt-2 font-display text-base font-bold text-slate-900 dark:text-white">{cert.title}</h4>
                  <p className="mt-1 text-xs font-semibold text-slate-700 dark:text-slate-300">Awarded to {cert.studentName}</p>
                  <p className="mt-1 text-xs text-slate-500">{cert.description}</p>
                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                    <span className="text-[11px] text-slate-400">
                      Signed by {cert.issuedByName} · {new Date(cert.issuedAt).toLocaleDateString()}
                    </span>
                    <button
                      onClick={() => setPreviewCert(cert)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600"
                    >
                      <Printer className="h-3.5 w-3.5" /> View / Print
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Printable Certificate Modal */}
      {previewCert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-2xl border-4 border-double border-blue-800 bg-white p-8 text-center shadow-2xl">
            <div className="flex justify-end">
              <button onClick={() => setPreviewCert(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-blue-50 text-blue-700">
              <Award className="h-8 w-8" />
            </div>
            <p className="mt-3 text-xs font-bold uppercase tracking-[0.25em] text-blue-700">
              Certificate of {previewCert.category}
            </p>
            <h3 className="mt-2 font-display text-3xl font-extrabold text-slate-900">
              {previewCert.title}
            </h3>
            <p className="mt-4 text-sm text-slate-500">This certificate is proudly presented to</p>
            <p className="mt-1 font-display text-3xl font-extrabold text-blue-800">
              {previewCert.studentName}
            </p>
            <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-slate-600">
              {previewCert.description}
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-5 text-left text-xs text-slate-600">
              <div>
                <p className="font-bold text-slate-900">{previewCert.issuedByName}</p>
                <p>Authorized Educator · EDU by DeenJourney</p>
              </div>
              <div className="flex flex-col items-center gap-1.5">
                <CertificateQrCode
                  code={previewCert.verificationCode}
                  size={74}
                  caption="Scan to Verify"
                />
                <div className="flex items-center gap-1 font-mono text-[11px] text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {previewCert.verificationCode}
                </div>
              </div>
              <div className="text-right">
                <p className="font-bold text-slate-900">{new Date(previewCert.issuedAt).toLocaleDateString()}</p>
                <p>Date of Issue</p>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => handlePrintCertificate(previewCert)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Printer className="h-4 w-4" /> Print / Save PDF
              </button>
              <button
                type="button"
                onClick={() => handleDownloadCertificatePng(previewCert)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Download className="h-4 w-4" /> Download PNG
              </button>
              <button
                type="button"
                onClick={() => setPreviewCert(null)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700"
              >
                <CheckCircle2 className="h-4 w-4" /> Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
