import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, ExternalLink, QrCode } from 'lucide-react';

export function buildCertificateVerificationUrl(code: string): string {
  const cleaned = String(code || '').trim().toUpperCase();
  if (typeof window === 'undefined') {
    return `?view=verify_cert&code=${encodeURIComponent(cleaned)}`;
  }
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}?view=verify_cert&code=${encodeURIComponent(cleaned)}`;
}

export async function generateCertificateQrDataUrl(
  code: string,
  width = 240
): Promise<string> {
  const url = buildCertificateVerificationUrl(code);
  return QRCode.toDataURL(url, {
    width,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

interface CertificateQrCodeProps {
  /** Certificate Number (e.g. EDU-CERT-2026-4102) or Verification Code (e.g. VRF-ALN26X / CERT-...) */
  code: string;
  /** Visual size in pixels of the rendered QR image */
  size?: number;
  /** Compact mode embeds directly inside printable certificate footers */
  compact?: boolean;
  /** Optional caption shown underneath the QR code */
  caption?: string;
  /** Show Copy Verification Link & Download QR PNG action buttons (hidden when printing) */
  showActions?: boolean;
}

export const CertificateQrCode: React.FC<CertificateQrCodeProps> = ({
  code,
  size = 84,
  compact = true,
  caption = 'Scan to Verify',
  showActions = false,
}) => {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const verificationUrl = buildCertificateVerificationUrl(code);

  useEffect(() => {
    let cancelled = false;
    if (!code) {
      setDataUrl('');
      return;
    }
    generateCertificateQrDataUrl(code, Math.max(size * 3, 240))
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [code, size]);

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(verificationUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadQr = () => {
    if (!dataUrl) return;
    const safeCode = code.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `edu-verify-qr-${safeCode || 'certificate'}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  if (compact) {
    return (
      <div className="inline-flex flex-col items-center">
        <a
          href={verificationUrl}
          title={`Verify certificate ${code} online`}
          className="block rounded-lg border border-slate-300 bg-white p-1.5 shadow-2xs transition hover:border-blue-600 print:border-slate-400 print:shadow-none"
        >
          {dataUrl ? (
            <img
              src={dataUrl}
              alt={`QR code to verify certificate ${code}`}
              width={size}
              height={size}
              style={{ width: size, height: size }}
              className="block object-contain"
            />
          ) : (
            <div
              style={{ width: size, height: size }}
              className="flex items-center justify-center bg-slate-50 text-slate-400"
            >
              <QrCode className="h-6 w-6" />
            </div>
          )}
        </a>
        {caption && (
          <span className="mt-1 font-mono text-[9px] font-bold uppercase tracking-wider text-slate-600">
            {caption}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center gap-4">
        <a
          href={verificationUrl}
          title={`Open direct verification link for ${code}`}
          className="shrink-0 rounded-xl border border-slate-200 bg-white p-2 shadow-xs transition hover:border-blue-600"
        >
          {dataUrl ? (
            <img
              src={dataUrl}
              alt={`QR code linking to certificate verification for ${code}`}
              width={size}
              height={size}
              style={{ width: size, height: size }}
              className="block object-contain"
            />
          ) : (
            <div
              style={{ width: size, height: size }}
              className="flex items-center justify-center bg-slate-50 text-slate-400"
            >
              <QrCode className="h-8 w-8" />
            </div>
          )}
        </a>

        <div className="min-w-0 flex-1">
          <div className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
            <QrCode className="h-3.5 w-3.5" />
            Direct Verification QR Code
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Scan with any phone camera to open the EDU by DeenJourney Certificate Verification page
            and instantly verify <strong className="font-mono">{code}</strong>.
          </p>
          <p className="mt-1.5 truncate rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {verificationUrl}
          </p>

          {showActions && (
            <div className="no-print mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadQr}
                disabled={!dataUrl}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <Download className="h-3.5 w-3.5" />
                Download QR PNG
              </button>
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Link Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Verify Link
                  </>
                )}
              </button>
              <a
                href={verificationUrl}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Link
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
