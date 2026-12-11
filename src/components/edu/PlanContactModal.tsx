import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Mail,
  MessageCircle,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useEscapeKey } from '../../lib/keyboardShortcuts';
import type { PricingConfig, PricingPlanConfig } from '../../types';

export const DEFAULT_WHATSAPP_PRIMARY = '9036698144';
export const DEFAULT_WHATSAPP_SECONDARY = '9916798144';
export const DEFAULT_INQUIRY_EMAIL = 'mohammedshoaib1196@gmail.com';

export function isPlanFree(plan: Pick<PricingPlanConfig, 'id' | 'price' | 'isFree'>): boolean {
  if (typeof plan.isFree === 'boolean') return plan.isFree;
  const priceStr = String(plan.price || '').trim().toLowerCase();
  const idStr = String(plan.id || '').toLowerCase();
  return (
    idStr.includes('free') ||
    priceStr === '$0' ||
    priceStr === '₹0' ||
    priceStr === '0' ||
    priceStr.startsWith('free') ||
    priceStr.startsWith('$0 ') ||
    priceStr.startsWith('₹0 ')
  );
}

export function normalizeWhatsAppDigits(rawPhone?: string): string {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return `91${DEFAULT_WHATSAPP_PRIMARY}`;
  // Standard 10-digit Indian mobile numbers get the +91 country code automatically
  if (digits.length === 10) return `91${digits}`;
  return digits.slice(0, 15);
}

export function formatDisplayPhone(rawPhone?: string): string {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return '+91 90366 98144';
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return `+${digits}`;
}

export function buildWhatsAppUrl(rawPhone: string, message: string): string {
  const digits = normalizeWhatsAppDigits(rawPhone);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function buildEmailUrl(email: string, subject: string, body: string): string {
  const cleanEmail = String(email || DEFAULT_INQUIRY_EMAIL).trim();
  return `mailto:${encodeURIComponent(cleanEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function buildPlanInquiryMessage(params: {
  planName: string;
  planPrice: string;
  offerCode?: string;
  name?: string;
  instituteName?: string;
  phone?: string;
  email?: string;
  note?: string;
}): string {
  const lines = [
    `Assalamu Alaikum / Hello EDU by DeenJourney Founder,`,
    `I would like to activate the "${params.planName}" plan (${params.planPrice || 'Custom'}).`,
  ];
  if (params.offerCode) lines.push(`Offer Code: ${params.offerCode}`);
  if (params.name?.trim()) lines.push(`Name: ${params.name.trim()}`);
  if (params.instituteName?.trim()) lines.push(`Institute / School: ${params.instituteName.trim()}`);
  if (params.phone?.trim()) lines.push(`Phone / WhatsApp: ${params.phone.trim()}`);
  if (params.email?.trim()) lines.push(`Email: ${params.email.trim()}`);
  if (params.note?.trim()) lines.push(`Details: ${params.note.trim()}`);
  lines.push(`Please share payment details so we can confirm personally and activate the plan from Founder Admin.`);
  return lines.join('\n');
}

interface PlanContactModalProps {
  open: boolean;
  plan: PricingPlanConfig | null;
  pricingConfig: PricingConfig;
  defaultName?: string;
  defaultEmail?: string;
  defaultPhone?: string;
  defaultInstituteName?: string;
  onClose: () => void;
  onStartFreeInstead?: () => void;
}

export const PlanContactModal: React.FC<PlanContactModalProps> = ({
  open,
  plan,
  pricingConfig,
  defaultName = '',
  defaultEmail = '',
  defaultPhone = '',
  defaultInstituteName = '',
  onClose,
  onStartFreeInstead,
}) => {
  useEscapeKey(open, onClose);

  const [name, setName] = useState(defaultName);
  const [instituteName, setInstituteName] = useState(defaultInstituteName);
  const [phone, setPhone] = useState(defaultPhone);
  const [email, setEmail] = useState(defaultEmail);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setName(defaultName);
      setInstituteName(defaultInstituteName);
      setPhone(defaultPhone);
      setEmail(defaultEmail);
      setNote('');
      setSubmitted(false);
      setError('');
    }
  }, [open, defaultName, defaultInstituteName, defaultPhone, defaultEmail, plan?.id]);

  if (!open || !plan) return null;

  const waPrimary = pricingConfig.whatsappPrimary || DEFAULT_WHATSAPP_PRIMARY;
  const waSecondary = pricingConfig.whatsappSecondary || DEFAULT_WHATSAPP_SECONDARY;
  const inquiryEmail = pricingConfig.inquiryEmail || DEFAULT_INQUIRY_EMAIL;
  const activeOfferCode =
    pricingConfig.offerBannerEnabled && pricingConfig.offerCode ? pricingConfig.offerCode : '';

  const messageText = buildPlanInquiryMessage({
    planName: plan.name,
    planPrice: plan.price,
    offerCode: activeOfferCode,
    name,
    instituteName,
    phone,
    email,
    note,
  });

  const waPrimaryHref = buildWhatsAppUrl(waPrimary, messageText);
  const waSecondaryHref = waSecondary ? buildWhatsAppUrl(waSecondary, messageText) : '';
  const emailHref = buildEmailUrl(
    inquiryEmail,
    `EDU by DeenJourney Plan Request: ${plan.name} (${plan.price})`,
    messageText
  );

  const handleSaveInquiry = async (channel: 'whatsapp' | 'email' | 'direct') => {
    if (!name.trim() && !instituteName.trim()) {
      setError('Please enter your Name or Institute Name before saving the request.');
      return;
    }
    if (!phone.trim() && !email.trim()) {
      setError('Please enter your WhatsApp/Phone number or Email so the Founder can contact you.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await apiFetch('/api/public/plan-inquiries', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          instituteName: instituteName.trim(),
          phone: phone.trim(),
          email: email.trim(),
          planId: plan.id,
          planName: plan.name,
          planPrice: plan.price,
          preferredChannel: channel,
          message: note.trim(),
        }),
      });
      setSubmitted(true);
    } catch (err: any) {
      setError(err?.message || 'Could not submit plan request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              Direct Founder Activation · Zero Payment Gateways
            </div>
            <h3 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
              {plan.name}{' '}
              <span className="font-mono text-base font-semibold text-blue-600 dark:text-blue-400">
                ({plan.price})
              </span>
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Chat directly with the Founder on WhatsApp or send an Email. Payment is settled personally and your plan is activated directly from Founder Admin.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Direct 1-Click WhatsApp & Email Buttons */}
        <div className="mt-4 space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/25">
          <p className="text-xs font-semibold text-emerald-950 dark:text-emerald-200">
            Instant Direct Contact (Message Auto-Filled)
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <a
              href={waPrimaryHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4 shrink-0" />
              <span>WhatsApp {formatDisplayPhone(waPrimary)}</span>
              <ExternalLink className="h-3 w-3 shrink-0 opacity-80" />
            </a>
            {waSecondaryHref && (
              <a
                href={waSecondaryHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800"
              >
                <MessageCircle className="h-4 w-4 shrink-0" />
                <span>WhatsApp {formatDisplayPhone(waSecondary)}</span>
                <ExternalLink className="h-3 w-3 shrink-0 opacity-80" />
              </a>
            )}
          </div>
          <a
            href={emailHref}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            <Mail className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            <span>Email Founder: {inquiryEmail}</span>
          </a>
        </div>

        {/* Optional Details + Log Request inside Founder Admin */}
        <div className="mt-4 space-y-3">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Add Your Details (auto-included in WhatsApp/Email &amp; sent to Founder Admin)
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your Full Name"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="text"
              value={instituteName}
              onChange={(e) => setInstituteName(e.target.value)}
              placeholder="School / Institute Name"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Your WhatsApp / Phone Number"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Your Email Address"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Number of teachers/students, Online/Offline campus needs, or custom requirements (optional)"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          />

          {error && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </p>
          )}

          {submitted ? (
            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <div>
                <p className="font-semibold">Plan request sent to Founder Admin!</p>
                <p className="mt-0.5 opacity-90">
                  You can also tap WhatsApp or Email above to chat right away. Once confirmed, the Founder will activate your plan directly from Admin.
                </p>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSaveInquiry('whatsapp')}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-700"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? 'Sending Request...' : 'Send Plan Request to Founder Admin'}
            </button>
          )}
        </div>

        {onStartFreeInstead && (
          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
            <span className="text-slate-500">Prefer to start free right now?</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onStartFreeInstead();
              }}
              className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
            >
              Continue with Free Plan →
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
