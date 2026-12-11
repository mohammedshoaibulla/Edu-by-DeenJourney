import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, MessageCircle, X } from 'lucide-react';
import { useEscapeKey } from '../../lib/keyboardShortcuts';
import type { PricingConfig } from '../../types';
import {
  buildWhatsAppUrl,
  DEFAULT_WHATSAPP_PRIMARY,
  DEFAULT_WHATSAPP_SECONDARY,
  formatDisplayPhone,
} from './PlanContactModal';

interface FloatingWhatsAppWidgetProps {
  pricingConfig: PricingConfig;
  defaultName?: string;
  onViewPricing?: () => void;
}

export const FloatingWhatsAppWidget: React.FC<FloatingWhatsAppWidgetProps> = ({
  pricingConfig,
  defaultName = '',
  onViewPricing,
}) => {
  const [open, setOpen] = useState(false);
  const [selectedPlanName, setSelectedPlanName] = useState<string>('Course Plans Inquiry');
  const [customNote, setCustomNote] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEscapeKey(open, () => setOpen(false));

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const primaryNumber = pricingConfig.whatsappPrimary || DEFAULT_WHATSAPP_PRIMARY;
  const secondaryNumber = pricingConfig.whatsappSecondary || DEFAULT_WHATSAPP_SECONDARY;

  const planOptions = [
    'Course Plans Inquiry',
    ...pricingConfig.plans.map((p) => `${p.name} (${p.price})`),
    'Custom School / Institute Plan',
  ];

  const buildQuickMessage = () => {
    const lines = [
      'Assalamu Alaikum / Hello EDU by DeenJourney Team,',
      `I would like to know more about: ${selectedPlanName}.`,
    ];
    if (defaultName.trim()) {
      lines.push(`Name: ${defaultName.trim()}`);
    }
    if (customNote.trim()) {
      lines.push(`Question: ${customNote.trim()}`);
    }
    lines.push('Please share course plan details and activation steps.');
    return lines.join('\n');
  };

  const quickMessage = buildQuickMessage();
  const primaryHref = buildWhatsAppUrl(primaryNumber, quickMessage);
  const secondaryHref = secondaryNumber ? buildWhatsAppUrl(secondaryNumber, quickMessage) : '';

  return (
    <div
      ref={containerRef}
      className="fixed bottom-[4.75rem] right-3.5 z-40 flex flex-col items-end md:bottom-5 md:right-5"
    >
      {/* Quick-Contact Panel (opens strictly on user click) */}
      {open && (
        <div
          role="dialog"
          aria-label="WhatsApp Course Plans Quick Contact"
          className="mb-3 w-[calc(100vw-2rem)] max-w-sm origin-bottom-right rounded-2xl border border-slate-200 bg-white shadow-xl transition duration-150 dark:border-slate-800 dark:bg-slate-900"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                WhatsApp Course Plan Desk
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Chat directly with our Founder for plan pricing &amp; instant activation.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close WhatsApp quick contact"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Body */}
          <div className="space-y-4 p-5">
            <div>
              <label
                htmlFor="wa-quick-plan-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Select course plan topic
              </label>
              <select
                id="wa-quick-plan-select"
                value={selectedPlanName}
                onChange={(e) => setSelectedPlanName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {planOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="wa-quick-note"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Optional message
              </label>
              <input
                id="wa-quick-note"
                type="text"
                maxLength={220}
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="e.g. 5 teachers & 150 students, offline + online"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="space-y-2">
              <a
                href={primaryHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl bg-emerald-600 px-4 py-2.5 text-white transition hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <MessageCircle className="h-4 w-4 shrink-0" />
                  <span className="min-w-0">
                    <span className="block font-mono text-xs font-semibold tabular-nums">
                      {formatDisplayPhone(primaryNumber)}
                    </span>
                    <span className="block text-[11px] text-emerald-100">
                      Primary WhatsApp · Instant chat
                    </span>
                  </span>
                </span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-90" />
              </a>

              {secondaryHref && (
                <a
                  href={secondaryHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-slate-900 transition hover:border-emerald-300 hover:bg-emerald-50/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:border-emerald-700 dark:hover:bg-emerald-950/30"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <MessageCircle className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span className="min-w-0">
                      <span className="block font-mono text-xs font-semibold tabular-nums">
                        {formatDisplayPhone(secondaryNumber)}
                      </span>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        Alternate WhatsApp · Course plans
                      </span>
                    </span>
                  </span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                </a>
              )}
            </div>

            {onViewPricing && (
              <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">Compare plan tiers</span>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onViewPricing();
                  }}
                  className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  View all plans
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Floating Trigger Button */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={open ? 'Close WhatsApp quick contact' : 'Chat on WhatsApp about course plans'}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg transition duration-150 hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
      >
        {open ? (
          <>
            <X className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap">Close</span>
          </>
        ) : (
          <>
            <MessageCircle className="h-4 w-4 shrink-0" />
            <span className="hidden whitespace-nowrap sm:inline">WhatsApp Plans</span>
          </>
        )}
      </button>
    </div>
  );
};
