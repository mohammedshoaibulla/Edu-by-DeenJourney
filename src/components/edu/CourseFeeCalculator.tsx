import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  Calendar,
  Check,
  ExternalLink,
  GraduationCap,
  MessageCircle,
  RotateCcw,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { FeeCalculatorConfig, PricingConfig } from '../../types';
import {
  buildWhatsAppUrl,
  DEFAULT_WHATSAPP_PRIMARY,
  formatDisplayPhone,
} from './PlanContactModal';

const FALLBACK_CONFIG: FeeCalculatorConfig = {
  currencySymbol: '₹',
  heading: 'Course fee & monthly installment calculator',
  subheading:
    'Select your subjects, choose Online or Offline Campus mode, and compare monthly tuition and installment splits with automatic multi-subject bundle savings.',
  bundle2DiscountPct: 8,
  bundle4DiscountPct: 15,
  subjects: [
    {
      id: 'mathematics',
      name: 'Mathematics',
      detail: 'Step-by-step AI solver, geometry & exam drills',
      monthlyFee: 900,
    },
    {
      id: 'science',
      name: 'Science (Phy · Chem · Bio)',
      detail: 'Virtual Science Lab, diagrams & concept notes',
      monthlyFee: 950,
    },
    {
      id: 'english',
      name: 'English & Communication',
      detail: 'Grammar, reading comprehension & structured writing',
      monthlyFee: 700,
    },
    {
      id: 'arabic_deen',
      name: 'Arabic & Islamic Studies',
      detail: 'Guided curriculum, Tajweed & structured lessons',
      monthlyFee: 800,
    },
    {
      id: 'social_science',
      name: 'Social Science',
      detail: 'History, geography, civics & visual revision',
      monthlyFee: 650,
    },
    {
      id: 'computer_science',
      name: 'Computer Science',
      detail: 'Logical thinking, coding basics & projects',
      monthlyFee: 900,
    },
  ],
  modes: [
    { id: 'online', label: 'Online Live', monthlyAddon: 0, note: 'Live whiteboard + Meet' },
    { id: 'offline', label: 'Offline Campus', monthlyAddon: 250, note: 'Physical room + Smart Board' },
    { id: 'hybrid', label: 'Hybrid (Both)', monthlyAddon: 350, note: 'Online + Offline access' },
  ],
  terms: [
    { months: 1, label: '1 Month', discountPct: 0, allowedInstallments: [1] },
    { months: 3, label: '3 Months', discountPct: 5, allowedInstallments: [1, 2, 3] },
    { months: 6, label: '6 Months', discountPct: 10, allowedInstallments: [1, 2, 3, 6] },
    { months: 12, label: '12 Months', discountPct: 15, allowedInstallments: [1, 2, 4, 6, 12] },
  ],
  concessions: [
    { id: 'none', label: 'Standard', discountPct: 0 },
    { id: 'sibling', label: 'Sibling (10%)', discountPct: 10 },
    { id: 'merit', label: 'Merit (15%)', discountPct: 15 },
    { id: 'scholarship_50', label: 'Middle-Class Scholarship (50%)', discountPct: 50 },
  ],
};

interface CourseFeeCalculatorProps {
  pricingConfig: PricingConfig;
  onBookTrial?: () => void;
  onOpenScholarship?: () => void;
}

export const CourseFeeCalculator: React.FC<CourseFeeCalculatorProps> = ({
  pricingConfig,
  onBookTrial,
  onOpenScholarship,
}) => {
  const [config, setConfig] = useState<FeeCalculatorConfig>(FALLBACK_CONFIG);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([
    'mathematics',
    'science',
  ]);
  const [learningMode, setLearningMode] = useState<'online' | 'offline' | 'hybrid'>('online');
  const [termMonths, setTermMonths] = useState<number>(3);
  const [installmentCount, setInstallmentCount] = useState<number>(3);
  const [concession, setConcession] = useState<string>('none');

  useEffect(() => {
    let active = true;
    apiFetch<{ config: FeeCalculatorConfig }>('/api/public/fee-calculator')
      .then((res) => {
        if (!active || !res?.config?.subjects?.length) return;
        const cfg = res.config;
        setConfig(cfg);
        setSelectedSubjectIds((prev) => {
          const valid = prev.filter((id) => cfg.subjects.some((s) => s.id === id));
          return valid.length > 0 ? valid : cfg.subjects.slice(0, 2).map((s) => s.id);
        });
        if (!cfg.modes.some((m) => m.id === learningMode) && cfg.modes[0]) {
          setLearningMode(cfg.modes[0].id);
        }
        if (!cfg.terms.some((t) => t.months === termMonths) && cfg.terms[0]) {
          const firstTerm = cfg.terms[Math.min(1, cfg.terms.length - 1)] || cfg.terms[0];
          setTermMonths(firstTerm.months);
          setInstallmentCount(
            firstTerm.allowedInstallments[firstTerm.allowedInstallments.length - 1] || 1
          );
        }
        if (!cfg.concessions.some((c) => c.id === concession) && cfg.concessions[0]) {
          setConcession(cfg.concessions[0].id);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const formatMoney = (amount: number): string =>
    `${config.currencySymbol || '₹'}${Math.round(amount).toLocaleString('en-IN')}`;

  const toggleSubject = (id: string) => {
    setSelectedSubjectIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const activeTerm = useMemo(
    () => config.terms.find((t) => t.months === termMonths) || config.terms[0] || FALLBACK_CONFIG.terms[0],
    [config.terms, termMonths]
  );

  const allowedInstallments = useMemo(() => {
    const list = activeTerm?.allowedInstallments?.length ? activeTerm.allowedInstallments : [1];
    return list;
  }, [activeTerm]);

  const effectiveInstallments = allowedInstallments.includes(installmentCount)
    ? installmentCount
    : allowedInstallments[allowedInstallments.length - 1] || 1;

  const estimate = useMemo(() => {
    const picked = config.subjects.filter((s) => selectedSubjectIds.includes(s.id));
    const subjectsMonthlyRaw = picked.reduce((sum, s) => sum + Number(s.monthlyFee || 0), 0);
    const modeInfo = config.modes.find((m) => m.id === learningMode) || config.modes[0] || FALLBACK_CONFIG.modes[0];
    const modeAddonMonthly = picked.length > 0 ? Number(modeInfo.monthlyAddon || 0) : 0;

    const bundlePct =
      picked.length >= 4
        ? Number(config.bundle4DiscountPct || 0)
        : picked.length >= 2
          ? Number(config.bundle2DiscountPct || 0)
          : 0;
    const bundleDiscountMonthly = Math.round((subjectsMonthlyRaw * bundlePct) / 100);
    const afterBundleMonthly = subjectsMonthlyRaw - bundleDiscountMonthly + modeAddonMonthly;

    const concessionInfo =
      config.concessions.find((c) => c.id === concession) ||
      config.concessions[0] || { id: 'none', label: 'Standard', discountPct: 0 };

    const months = Math.max(1, Number(activeTerm.months || 1));
    const grossTermTotal = afterBundleMonthly * months;
    const termDiscount = Math.round((grossTermTotal * Number(activeTerm.discountPct || 0)) / 100);
    const afterTermTotal = grossTermTotal - termDiscount;
    const concessionDiscount = Math.round(
      (afterTermTotal * Number(concessionInfo.discountPct || 0)) / 100
    );
    const netTermTotal = Math.max(0, afterTermTotal - concessionDiscount);

    const totalSavings = bundleDiscountMonthly * months + termDiscount + concessionDiscount;
    const effectiveMonthly = months > 0 ? Math.round(netTermTotal / months) : 0;

    const schedule: { index: number; label: string; amount: number }[] = [];
    if (netTermTotal > 0) {
      const basePart = Math.floor(netTermTotal / effectiveInstallments);
      const remainder = netTermTotal - basePart * effectiveInstallments;
      const monthStep = Math.max(1, Math.round(months / effectiveInstallments));

      for (let i = 0; i < effectiveInstallments; i++) {
        const amount = basePart + (i === 0 ? remainder : 0);
        const dueLabel =
          i === 0
            ? 'On Enrollment'
            : effectiveInstallments === months
              ? `Month ${i + 1}`
              : `Month ${Math.min(months, i * monthStep + 1)}`;
        schedule.push({
          index: i + 1,
          label: dueLabel,
          amount,
        });
      }
    }

    return {
      picked,
      subjectsMonthlyRaw,
      modeInfo,
      modeAddonMonthly,
      bundlePct,
      bundleDiscountMonthly,
      termInfo: activeTerm,
      termDiscount,
      concessionInfo,
      concessionDiscount,
      totalSavings,
      netTermTotal,
      effectiveMonthly,
      perInstallment: schedule[0]?.amount || 0,
      schedule,
      months,
    };
  }, [config, selectedSubjectIds, learningMode, activeTerm, effectiveInstallments, concession]);

  const primaryWhatsApp = pricingConfig.whatsappPrimary || DEFAULT_WHATSAPP_PRIMARY;

  const whatsappEstimateHref = useMemo(() => {
    const subjectNames =
      estimate.picked.length > 0
        ? estimate.picked.map((s) => s.name).join(', ')
        : 'Custom subject selection';
    const lines = [
      'Assalamu Alaikum / Hello EDU by DeenJourney Team,',
      'I used the Course Fee & Installment Calculator and would like to confirm admission details:',
      `Subjects (${estimate.picked.length}): ${subjectNames}`,
      `Learning Mode: ${estimate.modeInfo.label}`,
      `Plan Term: ${estimate.termInfo.label} (${effectiveInstallments} ${
        effectiveInstallments === 1 ? 'payment' : 'installments'
      })`,
      estimate.concessionInfo.discountPct > 0
        ? `Concession Selected: ${estimate.concessionInfo.label}`
        : '',
      `Estimated Monthly Tuition: ${formatMoney(estimate.effectiveMonthly)}/month`,
      `Estimated Term Total: ${formatMoney(estimate.netTermTotal)}`,
      'Please share batch availability and enrollment steps.',
    ].filter(Boolean);

    return buildWhatsAppUrl(primaryWhatsApp, lines.join('\n'));
  }, [estimate, effectiveInstallments, primaryWhatsApp, config.currencySymbol]);

  const handleReset = () => {
    setSelectedSubjectIds(config.subjects.slice(0, 2).map((s) => s.id));
    setLearningMode(config.modes[0]?.id || 'online');
    const defaultTerm = config.terms[1] || config.terms[0];
    if (defaultTerm) {
      setTermMonths(defaultTerm.months);
      setInstallmentCount(
        defaultTerm.allowedInstallments[defaultTerm.allowedInstallments.length - 1] || 1
      );
    }
    setConcession(config.concessions[0]?.id || 'none');
  };

  return (
    <section
      id="fee-calculator"
      aria-labelledby="fee-calculator-heading"
      className="mt-2 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-100 pb-6 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
            Transparent Tuition Estimator
          </p>
          <h2
            id="fee-calculator-heading"
            className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 text-balance sm:text-3xl dark:text-white"
          >
            {config.heading}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {config.subheading}
          </p>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 sm:self-end dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset estimate
        </button>
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-12">
        {/* Left 7 columns: Subject selector & configuration controls */}
        <div className="space-y-6 lg:col-span-7">
          {/* Step 1: Subject Picker */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-900 dark:text-white">
                1. Select subjects{' '}
                <span className="font-mono font-normal tabular-nums text-slate-500 dark:text-slate-400">
                  ({selectedSubjectIds.length} of {config.subjects.length} selected)
                </span>
              </span>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedSubjectIds(config.subjects.map((s) => s.id))}
                  className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
                >
                  Select all
                </button>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedSubjectIds([])}
                  className="font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {config.subjects.map((subj) => {
                const checked = selectedSubjectIds.includes(subj.id);
                return (
                  <button
                    key={subj.id}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => toggleSubject(subj.id)}
                    className={`flex min-h-[72px] items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                      checked
                        ? 'border-blue-600 bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/35'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {subj.name}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {subj.detail}
                      </p>
                      <p className="mt-1.5 font-mono text-xs font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                        {formatMoney(subj.monthlyFee)}/mo
                      </p>
                    </div>
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                        checked
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800'
                      }`}
                    >
                      {checked && <Check className="h-3.5 w-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>

            {(config.bundle2DiscountPct > 0 || config.bundle4DiscountPct > 0) && (
              <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
                Bundle savings apply automatically:{' '}
                <strong className="font-semibold text-slate-700 dark:text-slate-200">
                  {config.bundle2DiscountPct}% off
                </strong>{' '}
                for 2–3 subjects ·{' '}
                <strong className="font-semibold text-slate-700 dark:text-slate-200">
                  {config.bundle4DiscountPct}% off
                </strong>{' '}
                for 4+ subjects.
              </p>
            )}
          </div>

          {/* Step 2: Learning Mode */}
          <div>
            <span className="block text-xs font-semibold text-slate-900 dark:text-white">
              2. Learning mode
            </span>
            <div
              role="radiogroup"
              aria-label="Choose learning mode"
              className="mt-2 grid gap-2 sm:grid-cols-3"
            >
              {config.modes.map((opt) => {
                const active = learningMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setLearningMode(opt.id)}
                    className={`rounded-xl border px-3.5 py-2.5 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                      active
                        ? 'border-blue-600 bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/35'
                        : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        {opt.label}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        {opt.monthlyAddon === 0 ? 'Base' : `+${formatMoney(opt.monthlyAddon)}`}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {opt.note}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 3: Term & Installments */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <span className="block text-xs font-semibold text-slate-900 dark:text-white">
                3. Billing duration
              </span>
              <div className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
                {config.terms.map((t) => {
                  const active = activeTerm.months === t.months;
                  return (
                    <button
                      key={t.months}
                      type="button"
                      onClick={() => {
                        setTermMonths(t.months);
                        setInstallmentCount(
                          t.allowedInstallments[t.allowedInstallments.length - 1] || 1
                        );
                      }}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {t.label}
                      {t.discountPct > 0 ? ` · -${t.discountPct}%` : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-900 dark:text-white">
                4. Installment split (EMI)
              </span>
              <div className="mt-2 flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
                {allowedInstallments.map((count) => {
                  const active = effectiveInstallments === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setInstallmentCount(count)}
                      className={`flex-1 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {count === 1 ? 'Full' : `${count}x`}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Step 5: Optional Family / Scholarship Concession */}
          <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                5. Family or scholarship concession
              </span>
              {onOpenScholarship && (
                <button
                  type="button"
                  onClick={onOpenScholarship}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  <GraduationCap className="h-3.5 w-3.5" />
                  Apply for Middle-Class Scholarship →
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
              {config.concessions.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setConcession(c.id)}
                  className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                    concession === c.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right 5 columns: Live Tuition Summary & Installment Breakdown */}
        <div className="lg:col-span-5">
          <div className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-950/60">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <Calculator className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  Estimated Monthly Tuition
                </span>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {estimate.modeInfo.label} · {estimate.termInfo.label}
                </span>
              </div>

              {estimate.picked.length === 0 ? (
                <div className="mt-5 rounded-xl border border-slate-200 bg-white px-4 py-8 text-center dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    Select at least one subject
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Pick subjects on the left to calculate monthly tuition and installment plans.
                  </p>
                </div>
              ) : (
                <>
                  {/* Hero Price Readout */}
                  <div className="mt-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-baseline justify-between gap-2">
                      <div>
                        <p className="font-mono text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">
                          {formatMoney(estimate.effectiveMonthly)}
                          <span className="text-sm font-normal text-slate-500 dark:text-slate-400">
                            /mo
                          </span>
                        </p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {effectiveInstallments === 1
                            ? `Single payment of ${formatMoney(estimate.netTermTotal)} for ${estimate.termInfo.label}`
                            : `${effectiveInstallments} installments of ~${formatMoney(
                                estimate.perInstallment
                              )} · Total ${formatMoney(estimate.netTermTotal)}`}
                        </p>
                      </div>
                    </div>

                    {estimate.totalSavings > 0 && (
                      <p className="mt-2.5 border-t border-slate-100 pt-2.5 text-xs font-medium text-emerald-700 dark:border-slate-800 dark:text-emerald-400">
                        You save{' '}
                        <span className="font-mono font-bold tabular-nums">
                          {formatMoney(estimate.totalSavings)}
                        </span>{' '}
                        on this {estimate.termInfo.label.toLowerCase()} plan
                      </p>
                    )}
                  </div>

                  {/* Itemized Line-Item Breakdown */}
                  <dl className="mt-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                      <dt>
                        Subjects ({estimate.picked.length} × {estimate.months} mo)
                      </dt>
                      <dd className="font-mono tabular-nums">
                        {formatMoney(estimate.subjectsMonthlyRaw * estimate.months)}
                      </dd>
                    </div>
                    {estimate.modeAddonMonthly > 0 && (
                      <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                        <dt>
                          {estimate.modeInfo.label} facility ({estimate.months} mo)
                        </dt>
                        <dd className="font-mono tabular-nums">
                          +{formatMoney(estimate.modeAddonMonthly * estimate.months)}
                        </dd>
                      </div>
                    )}
                    {estimate.bundlePct > 0 && (
                      <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
                        <dt>Multi-subject bundle ({estimate.bundlePct}% off)</dt>
                        <dd className="font-mono tabular-nums">
                          -{formatMoney(estimate.bundleDiscountMonthly * estimate.months)}
                        </dd>
                      </div>
                    )}
                    {estimate.termDiscount > 0 && (
                      <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
                        <dt>
                          {estimate.termInfo.label} term savings ({estimate.termInfo.discountPct}% off)
                        </dt>
                        <dd className="font-mono tabular-nums">
                          -{formatMoney(estimate.termDiscount)}
                        </dd>
                      </div>
                    )}
                    {estimate.concessionDiscount > 0 && (
                      <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
                        <dt>{estimate.concessionInfo.label} concession</dt>
                        <dd className="font-mono tabular-nums">
                          -{formatMoney(estimate.concessionDiscount)}
                        </dd>
                      </div>
                    )}
                    <div className="flex items-center justify-between border-t border-slate-200 pt-2.5 text-sm font-bold text-slate-900 dark:border-slate-800 dark:text-white">
                      <dt>Total ({estimate.termInfo.label})</dt>
                      <dd className="font-mono tabular-nums">{formatMoney(estimate.netTermTotal)}</dd>
                    </div>
                  </dl>

                  {/* Installment Schedule */}
                  <div className="mt-4 rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2 text-[11px] font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-300">
                      <span>Installment Schedule</span>
                      <span className="font-mono tabular-nums">
                        {estimate.schedule.length}{' '}
                        {estimate.schedule.length === 1 ? 'payment' : 'payments'}
                      </span>
                    </div>
                    <div className="max-h-40 divide-y divide-slate-100 overflow-y-auto text-xs dark:divide-slate-800">
                      {estimate.schedule.map((row) => (
                        <div
                          key={row.index}
                          className="flex items-center justify-between px-3.5 py-2"
                        >
                          <span className="text-slate-600 dark:text-slate-300">
                            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                              #{row.index}
                            </span>{' '}
                            · {row.label}
                          </span>
                          <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                            {formatMoney(row.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Direct Action CTAs */}
            <div className="mt-5 space-y-2">
              <a
                href={whatsappEstimateHref}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700 ${
                  estimate.picked.length === 0 ? 'pointer-events-none opacity-50' : ''
                }`}
              >
                <MessageCircle className="h-4 w-4 shrink-0" />
                <span>Send Estimate on WhatsApp ({formatDisplayPhone(primaryWhatsApp)})</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-85" />
              </a>

              {onBookTrial && (
                <button
                  type="button"
                  onClick={onBookTrial}
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Calendar className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  Book a Free Trial Class First
                </button>
              )}

              <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
                Indicative tuition estimate · Final fees confirmed personally with no gateway charges
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
