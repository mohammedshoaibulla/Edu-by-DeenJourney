import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calculator,
  Calendar,
  Globe,
  GraduationCap,
  HelpCircle,
  Plus,
  Save,
  Tag,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type {
  FeeCalculatorConfig,
  FounderCmsSubTab,
  PricingConfig,
  PricingPlanConfig,
  PublicFaqActionView,
  PublicFaqCategory,
  PublicFaqItem,
  ScholarshipProgramConfig,
  SiteContentConfig,
  TrialDemoSlotConfig,
} from '../../types';

const FAQ_CATEGORIES: { id: PublicFaqCategory; label: string }[] = [
  { id: 'courses', label: 'Courses & Teaching' },
  { id: 'schedules', label: 'Schedules & Attendance' },
  { id: 'certificates', label: 'Certificates & ID Cards' },
  { id: 'scholarships', label: 'Scholarships & Fees' },
];

const FAQ_ACTION_VIEWS: { id: '' | PublicFaqActionView; label: string }[] = [
  { id: '', label: 'No Button' },
  { id: 'free_classes', label: 'Free Trial Classes' },
  { id: 'scholarships', label: 'Scholarships Page' },
  { id: 'fee_calculator', label: 'Fee & EMI Calculator' },
  { id: 'pricing', label: 'Plans & Pricing' },
  { id: 'verify_cert', label: 'Verify Certificate' },
  { id: 'verify_id', label: 'Verify ID Card' },
  { id: 'track_approval', label: 'Track Approval Status' },
  { id: 'contact', label: 'Contact Page' },
];

interface FounderSiteCmsPanelProps {
  initialSubTab?: FounderCmsSubTab;
  onPricingSaved?: (pricing: PricingConfig) => void;
}

export const FounderSiteCmsPanel: React.FC<FounderSiteCmsPanelProps> = ({
  initialSubTab = 'scholarship_rules',
  onPricingSaved,
}) => {
  const [subTab, setSubTab] = useState<FounderCmsSubTab>(initialSubTab);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [pricingConfig, setPricingConfig] = useState<PricingConfig | null>(null);
  const [feeConfig, setFeeConfig] = useState<FeeCalculatorConfig | null>(null);
  const [faqs, setFaqs] = useState<PublicFaqItem[]>([]);
  const [schConfig, setSchConfig] = useState<ScholarshipProgramConfig | null>(null);
  const [categoriesText, setCategoriesText] = useState('');
  const [trialSlots, setTrialSlots] = useState<TrialDemoSlotConfig[]>([]);
  const [siteContent, setSiteContent] = useState<SiteContentConfig | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const loadAllCms = async () => {
    setLoading(true);
    setError('');
    try {
      const [prcRes, feeRes, faqRes, schRes, trialRes, siteRes] = await Promise.all([
        apiFetch<{ pricing: PricingConfig }>('/api/public/pricing'),
        apiFetch<{ config: FeeCalculatorConfig }>('/api/public/fee-calculator'),
        apiFetch<{ items: PublicFaqItem[] }>('/api/public/faqs'),
        apiFetch<{ config: ScholarshipProgramConfig }>('/api/public/scholarship-config'),
        apiFetch<{ slots: TrialDemoSlotConfig[] }>('/api/founder/trial-slots'),
        apiFetch<{ content: SiteContentConfig }>('/api/public/site-content'),
      ]);
      if (prcRes?.pricing) setPricingConfig(prcRes.pricing);
      if (feeRes?.config) setFeeConfig(feeRes.config);
      if (Array.isArray(faqRes?.items)) setFaqs(faqRes.items);
      if (schRes?.config) {
        setSchConfig(schRes.config);
        setCategoriesText((schRes.config.eligibleCategories || []).join(', '));
      }
      if (Array.isArray(trialRes?.slots)) setTrialSlots(trialRes.slots);
      if (siteRes?.content) setSiteContent(siteRes.content);
    } catch (err: any) {
      setError(err?.message || 'Unable to load editable website settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllCms();
  }, []);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setError('');
    setTimeout(() => setNotice(''), 4500);
  };

  const handleSavePricingPlans = async () => {
    if (!pricingConfig) return;
    setSaving(true);
    setError('');
    try {
      const res = await apiFetch<{ ok: boolean; pricing: PricingConfig }>('/api/founder/pricing', {
        method: 'PUT',
        body: JSON.stringify(pricingConfig),
      });
      if (res?.pricing) {
        setPricingConfig(res.pricing);
        onPricingSaved?.(res.pricing);
      }
      flashNotice('Pricing plans, offers & WhatsApp contact numbers saved and published live!');
    } catch (err: any) {
      setError(err?.message || 'Could not save pricing plans.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTrialSlots = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await apiFetch<{ ok: boolean; slots: TrialDemoSlotConfig[] }>(
        '/api/founder/trial-slots',
        {
          method: 'PUT',
          body: JSON.stringify({ slots: trialSlots }),
        }
      );
      if (Array.isArray(res?.slots)) setTrialSlots(res.slots);
      flashNotice('Free trial demo classes schedule saved and published live!');
    } catch (err: any) {
      setError(err?.message || 'Could not save free trial demo classes.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSiteContent = async () => {
    if (!siteContent) return;
    setSaving(true);
    setError('');
    try {
      const res = await apiFetch<{ ok: boolean; content: SiteContentConfig }>(
        '/api/founder/site-content',
        {
          method: 'PUT',
          body: JSON.stringify(siteContent),
        }
      );
      if (res?.content) setSiteContent(res.content);
      flashNotice('Home page, announcements, contact info & footer text saved live!');
    } catch (err: any) {
      setError(err?.message || 'Could not save website content.');
    } finally {
      setSaving(false);
    }
  };

  const updatePricingPlanField = <K extends keyof PricingPlanConfig>(
    idx: number,
    field: K,
    value: PricingPlanConfig[K]
  ) => {
    setPricingConfig((prev) =>
      prev
        ? {
            ...prev,
            plans: prev.plans.map((p, i) => (i === idx ? { ...p, [field]: value } : p)),
          }
        : prev
    );
  };

  const handleSaveFeeCalculator = async () => {
    if (!feeConfig) return;
    setSaving(true);
    setError('');
    try {
      const res = await apiFetch<{ ok: boolean; config: FeeCalculatorConfig }>(
        '/api/founder/fee-calculator',
        {
          method: 'PUT',
          body: JSON.stringify(feeConfig),
        }
      );
      if (res?.config) setFeeConfig(res.config);
      flashNotice('Fee & EMI Calculator saved and published live!');
    } catch (err: any) {
      setError(err?.message || 'Could not save Fee & EMI Calculator settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveFaqs = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await apiFetch<{ ok: boolean; items: PublicFaqItem[] }>('/api/founder/faqs', {
        method: 'PUT',
        body: JSON.stringify({ items: faqs }),
      });
      if (Array.isArray(res?.items)) setFaqs(res.items);
      flashNotice('FAQs saved and published live to the public website!');
    } catch (err: any) {
      setError(err?.message || 'Could not save FAQs.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveScholarshipRules = async () => {
    if (!schConfig) return;
    setSaving(true);
    setError('');
    try {
      const parsedCategories = categoriesText
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
      const payload: ScholarshipProgramConfig = {
        ...schConfig,
        eligibleCategories:
          parsedCategories.length > 0 ? parsedCategories : schConfig.eligibleCategories,
      };
      const res = await apiFetch<{ ok: boolean; config: ScholarshipProgramConfig }>(
        '/api/founder/scholarship-config',
        {
          method: 'PUT',
          body: JSON.stringify(payload),
        }
      );
      if (res?.config) {
        setSchConfig(res.config);
        setCategoriesText(res.config.eligibleCategories.join(', '));
      }
      flashNotice('Scholarship eligibility criteria & tiers saved live!');
    } catch (err: any) {
      setError(err?.message || 'Could not save scholarship rules.');
    } finally {
      setSaving(false);
    }
  };

  const moveFaq = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= faqs.length) return;
    setFaqs((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
        Loading editable app settings...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & All-in-One 6-Section Sub-tabs */}
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Edit Everything — Live App &amp; Website Control Center
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Change scholarship eligibility criteria, pricing plans, tuition fees &amp; EMI, free trial classes, homepage text, WhatsApp numbers, or FAQs. Every save publishes live immediately.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-100 p-1.5 dark:bg-slate-800">
          {(
            [
              { id: 'scholarship_rules', label: 'Scholarship Criteria', icon: GraduationCap },
              { id: 'pricing_plans', label: 'Pricing & WhatsApp', icon: Tag },
              { id: 'fees_emi', label: 'Tuition Fees & EMI', icon: Calculator },
              { id: 'trial_classes', label: `Free Trial Classes (${trialSlots.length})`, icon: Calendar },
              { id: 'site_content', label: 'Home & Website Text', icon: Globe },
              { id: 'faqs', label: `FAQs (${faqs.length})`, icon: HelpCircle },
            ] as {
              id: FounderCmsSubTab;
              label: string;
              icon: React.ComponentType<{ className?: string }>;
            }[]
          ).map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 1: FEE & EMI CALCULATOR EDITOR                               */}
      {/* ==================================================================== */}
      {subTab === 'fees_emi' && feeConfig && (
        <div className="space-y-5">
          {/* General & Bundle Settings */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Calculator Title, Currency &amp; Bundle Discounts
            </h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Heading
                </label>
                <input
                  type="text"
                  value={feeConfig.heading}
                  onChange={(e) => setFeeConfig({ ...feeConfig, heading: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Currency Symbol
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={feeConfig.currencySymbol}
                  onChange={(e) => setFeeConfig({ ...feeConfig, currencySymbol: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    2-3 Subj %
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={feeConfig.bundle2DiscountPct}
                    onChange={(e) =>
                      setFeeConfig({ ...feeConfig, bundle2DiscountPct: Number(e.target.value) || 0 })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    4+ Subj %
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={70}
                    value={feeConfig.bundle4DiscountPct}
                    onChange={(e) =>
                      setFeeConfig({ ...feeConfig, bundle4DiscountPct: Number(e.target.value) || 0 })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>
              <div className="sm:col-span-2 lg:col-span-4">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Subheading
                </label>
                <input
                  type="text"
                  value={feeConfig.subheading}
                  onChange={(e) => setFeeConfig({ ...feeConfig, subheading: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>
          </div>

          {/* Subjects & Monthly Fees */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Subjects &amp; Monthly Tuition Fees ({feeConfig.subjects.length})
              </h3>
              <button
                type="button"
                onClick={() =>
                  setFeeConfig({
                    ...feeConfig,
                    subjects: [
                      ...feeConfig.subjects,
                      {
                        id: `subj_${Date.now()}`,
                        name: 'New Subject',
                        detail: 'Syllabus coverage & practice notes',
                        monthlyFee: 800,
                      },
                    ],
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Subject
              </button>
            </div>

            <div className="mt-3 space-y-2.5">
              {feeConfig.subjects.map((subj, idx) => (
                <div
                  key={subj.id}
                  className="grid items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-12 dark:border-slate-800 dark:bg-slate-950/50"
                >
                  <input
                    type="text"
                    value={subj.name}
                    onChange={(e) =>
                      setFeeConfig({
                        ...feeConfig,
                        subjects: feeConfig.subjects.map((s, i) =>
                          i === idx ? { ...s, name: e.target.value } : s
                        ),
                      })
                    }
                    placeholder="Subject Name"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 sm:col-span-3 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={subj.detail}
                    onChange={(e) =>
                      setFeeConfig({
                        ...feeConfig,
                        subjects: feeConfig.subjects.map((s, i) =>
                          i === idx ? { ...s, detail: e.target.value } : s
                        ),
                      })
                    }
                    placeholder="Short description"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 sm:col-span-5 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  />
                  <div className="flex items-center gap-1 sm:col-span-3">
                    <span className="text-xs font-semibold text-slate-500">
                      {feeConfig.currencySymbol}
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={subj.monthlyFee}
                      onChange={(e) =>
                        setFeeConfig({
                          ...feeConfig,
                          subjects: feeConfig.subjects.map((s, i) =>
                            i === idx ? { ...s, monthlyFee: Number(e.target.value) || 0 } : s
                          ),
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <span className="text-[11px] text-slate-500">/mo</span>
                  </div>
                  <div className="flex justify-end sm:col-span-1">
                    <button
                      type="button"
                      disabled={feeConfig.subjects.length <= 1}
                      onClick={() =>
                        setFeeConfig({
                          ...feeConfig,
                          subjects: feeConfig.subjects.filter((_, i) => i !== idx),
                        })
                      }
                      className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-40 dark:hover:bg-red-950/40"
                      title="Remove Subject"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Learning Modes & EMI Terms */}
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Learning Mode Add-ons */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Learning Mode Add-on Fees
              </h3>
              <div className="mt-3 space-y-2.5">
                {feeConfig.modes.map((m, idx) => (
                  <div
                    key={m.id}
                    className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-12 dark:border-slate-800 dark:bg-slate-950/50"
                  >
                    <input
                      type="text"
                      value={m.label}
                      onChange={(e) =>
                        setFeeConfig({
                          ...feeConfig,
                          modes: feeConfig.modes.map((x, i) =>
                            i === idx ? { ...x, label: e.target.value } : x
                          ),
                        })
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold sm:col-span-4 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={m.note}
                      onChange={(e) =>
                        setFeeConfig({
                          ...feeConfig,
                          modes: feeConfig.modes.map((x, i) =>
                            i === idx ? { ...x, note: e.target.value } : x
                          ),
                        })
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-5 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    />
                    <input
                      type="number"
                      min={0}
                      value={m.monthlyAddon}
                      onChange={(e) =>
                        setFeeConfig({
                          ...feeConfig,
                          modes: feeConfig.modes.map((x, i) =>
                            i === idx ? { ...x, monthlyAddon: Number(e.target.value) || 0 } : x
                          ),
                        })
                      }
                      title="Monthly add-on fee"
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs sm:col-span-3 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Duration & EMI Splits */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Billing Terms &amp; EMI Installment Splits
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setFeeConfig({
                      ...feeConfig,
                      terms: [
                        ...feeConfig.terms,
                        { months: 2, label: '2 Months', discountPct: 3, allowedInstallments: [1, 2] },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  <Plus className="h-3 w-3" />
                  Add Term
                </button>
              </div>
              <div className="mt-3 space-y-2.5">
                {feeConfig.terms.map((t, idx) => (
                  <div
                    key={`${t.months}_${idx}`}
                    className="grid items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-12 dark:border-slate-800 dark:bg-slate-950/50"
                  >
                    <input
                      type="number"
                      min={1}
                      max={36}
                      value={t.months}
                      onChange={(e) =>
                        setFeeConfig({
                          ...feeConfig,
                          terms: feeConfig.terms.map((x, i) =>
                            i === idx
                              ? {
                                  ...x,
                                  months: Math.max(1, Number(e.target.value) || 1),
                                  label: `${Math.max(1, Number(e.target.value) || 1)} Month${
                                    Math.max(1, Number(e.target.value) || 1) > 1 ? 's' : ''
                                  }`,
                                }
                              : x
                          ),
                        })
                      }
                      title="Months"
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={t.label}
                      onChange={(e) =>
                        setFeeConfig({
                          ...feeConfig,
                          terms: feeConfig.terms.map((x, i) =>
                            i === idx ? { ...x, label: e.target.value } : x
                          ),
                        })
                      }
                      placeholder="Label"
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold sm:col-span-3 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <div className="flex items-center gap-1 sm:col-span-2">
                      <input
                        type="number"
                        min={0}
                        max={80}
                        value={t.discountPct}
                        onChange={(e) =>
                          setFeeConfig({
                            ...feeConfig,
                            terms: feeConfig.terms.map((x, i) =>
                              i === idx ? { ...x, discountPct: Number(e.target.value) || 0 } : x
                            ),
                          })
                        }
                        title="Term Discount %"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                      <span className="text-[11px] text-slate-500">%</span>
                    </div>
                    <input
                      type="text"
                      value={t.allowedInstallments.join(', ')}
                      onChange={(e) => {
                        const nums = e.target.value
                          .split(',')
                          .map((v) => Math.max(1, Math.round(Number(v.trim()) || 0)))
                          .filter((v) => v > 0);
                        setFeeConfig({
                          ...feeConfig,
                          terms: feeConfig.terms.map((x, i) =>
                            i === idx
                              ? { ...x, allowedInstallments: nums.length ? nums : [1] }
                              : x
                          ),
                        });
                      }}
                      placeholder="EMIs: 1, 2, 3"
                      title="Allowed EMI splits (comma-separated)"
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs sm:col-span-4 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={feeConfig.terms.length <= 1}
                      onClick={() =>
                        setFeeConfig({
                          ...feeConfig,
                          terms: feeConfig.terms.filter((_, i) => i !== idx),
                        })
                      }
                      className="flex justify-end text-red-600 disabled:opacity-40 sm:col-span-1"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Concessions */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Concessions &amp; Scholarship Options in Calculator
              </h3>
              <button
                type="button"
                onClick={() =>
                  setFeeConfig({
                    ...feeConfig,
                    concessions: [
                      ...feeConfig.concessions,
                      { id: `conc_${Date.now()}`, label: 'Special Waiver (25%)', discountPct: 25 },
                    ],
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Concession
              </button>
            </div>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {feeConfig.concessions.map((c, idx) => (
                <div
                  key={c.id}
                  className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/50"
                >
                  <input
                    type="text"
                    value={c.label}
                    onChange={(e) =>
                      setFeeConfig({
                        ...feeConfig,
                        concessions: feeConfig.concessions.map((x, i) =>
                          i === idx ? { ...x, label: e.target.value } : x
                        ),
                      })
                    }
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={c.discountPct}
                    onChange={(e) =>
                      setFeeConfig({
                        ...feeConfig,
                        concessions: feeConfig.concessions.map((x, i) =>
                          i === idx ? { ...x, discountPct: Number(e.target.value) || 0 } : x
                        ),
                      })
                    }
                    className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <span className="text-xs text-slate-500">%</span>
                  <button
                    type="button"
                    disabled={feeConfig.concessions.length <= 1}
                    onClick={() =>
                      setFeeConfig({
                        ...feeConfig,
                        concessions: feeConfig.concessions.filter((_, i) => i !== idx),
                      })
                    }
                    className="text-red-600 disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveFeeCalculator}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save & Publish Fee & EMI Calculator'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 2: FAQs MANAGER                                              */}
      {/* ==================================================================== */}
      {subTab === 'faqs' && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Manage Public FAQ Questions ({faqs.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add new questions, edit answers, reorder, or link buttons to any page.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setFaqs((prev) => [
                    ...prev,
                    {
                      id: `faq_${Date.now()}`,
                      category: 'courses',
                      categoryLabel: 'Courses & Teaching',
                      question: '',
                      answer: '',
                    },
                  ])
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add FAQ Question
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveFaqs}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : 'Save All FAQs'}
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {faqs.map((faq, idx) => (
              <div
                key={faq.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-slate-500">
                    FAQ #{idx + 1}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveFaq(idx, -1)}
                      className="rounded-md border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      title="Move Up"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === faqs.length - 1}
                      onClick={() => moveFaq(idx, 1)}
                      className="rounded-md border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      title="Move Down"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={faqs.length <= 1}
                      onClick={() => setFaqs((prev) => prev.filter((_, i) => i !== idx))}
                      className="rounded-md border border-red-200 bg-white p-1 text-red-600 hover:bg-red-50 disabled:opacity-40 dark:border-red-900/60 dark:bg-slate-900"
                      title="Delete FAQ"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Question
                    </label>
                    <input
                      type="text"
                      value={faq.question}
                      onChange={(e) =>
                        setFaqs((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, question: e.target.value } : x))
                        )
                      }
                      placeholder="Enter the question visitors ask..."
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Category
                    </label>
                    <select
                      value={faq.category}
                      onChange={(e) => {
                        const cat = e.target.value as PublicFaqCategory;
                        const label =
                          FAQ_CATEGORIES.find((c) => c.id === cat)?.label || 'Courses & Teaching';
                        setFaqs((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, category: cat, categoryLabel: label } : x
                          )
                        );
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      {FAQ_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="mt-3">
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Answer
                  </label>
                  <textarea
                    rows={2}
                    value={faq.answer}
                    onChange={(e) =>
                      setFaqs((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, answer: e.target.value } : x))
                      )
                    }
                    placeholder="Write a clear, helpful answer..."
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  />
                </div>

                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Optional Action Button Target
                    </label>
                    <select
                      value={faq.action?.targetView || ''}
                      onChange={(e) => {
                        const v = e.target.value as '' | PublicFaqActionView;
                        setFaqs((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? {
                                  ...x,
                                  action: v
                                    ? {
                                        targetView: v,
                                        label: x.action?.label || 'Open Page',
                                      }
                                    : undefined,
                                }
                              : x
                          )
                        );
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      {FAQ_ACTION_VIEWS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  {faq.action && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Button Label
                      </label>
                      <input
                        type="text"
                        value={faq.action.label}
                        onChange={(e) =>
                          setFaqs((prev) =>
                            prev.map((x, i) =>
                              i === idx && x.action
                                ? { ...x, action: { ...x.action, label: e.target.value } }
                                : x
                            )
                          )
                        }
                        placeholder="e.g., Apply for Scholarship"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveFaqs}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save & Publish FAQs'}
            </button>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 3: SCHOLARSHIP ELIGIBILITY CRITERIA & TIERS EDITOR           */}
      {/* ==================================================================== */}
      {subTab === 'scholarship_rules' && schConfig && (
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Middle-Class Scholarship Eligibility Criteria &amp; Nadakacheri Settings
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Control income caps, eligible categories, document rules, and waiver tiers.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={schConfig.enabled}
                onChange={(e) => setSchConfig({ ...schConfig, enabled: e.target.checked })}
                className="h-4 w-4 rounded text-emerald-600"
              />
              Accepting Applications
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Program Title
              </label>
              <input
                type="text"
                value={schConfig.programTitle}
                onChange={(e) => setSchConfig({ ...schConfig, programTitle: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Target Group Label
              </label>
              <input
                type="text"
                value={schConfig.targetGroupLabel}
                onChange={(e) => setSchConfig({ ...schConfig, targetGroupLabel: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Program Subtitle
              </label>
              <input
                type="text"
                value={schConfig.programSubtitle}
                onChange={(e) => setSchConfig({ ...schConfig, programSubtitle: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Maximum Annual Family Income Cap (₹)
              </label>
              <input
                type="number"
                min={0}
                value={schConfig.maxAnnualIncome}
                onChange={(e) =>
                  setSchConfig({ ...schConfig, maxAnnualIncome: Number(e.target.value) || 0 })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Minimum Previous Class Marks (%) (0 = No minimum)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={schConfig.minAcademicPct}
                onChange={(e) =>
                  setSchConfig({ ...schConfig, minAcademicPct: Number(e.target.value) || 0 })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Eligible Caste / Category Options (comma-separated)
              </label>
              <input
                type="text"
                value={categoriesText}
                onChange={(e) => setCategoriesText(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Official Nadakacheri Portal URL
              </label>
              <input
                type="url"
                value={schConfig.nadakacheriPortalUrl}
                onChange={(e) =>
                  setSchConfig({ ...schConfig, nadakacheriPortalUrl: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Nadakacheri &amp; Document Instructions
              </label>
              <textarea
                rows={2}
                value={schConfig.nadakacheriInstructions}
                onChange={(e) =>
                  setSchConfig({ ...schConfig, nadakacheriInstructions: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={schConfig.requireIncomeCasteCert}
                onChange={(e) =>
                  setSchConfig({ ...schConfig, requireIncomeCasteCert: e.target.checked })
                }
                className="h-4 w-4 rounded text-emerald-600"
              />
              Require Income &amp; Caste Certificate + Nadakacheri RD Number
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={schConfig.requireAadhaarCard}
                onChange={(e) =>
                  setSchConfig({ ...schConfig, requireAadhaarCard: e.target.checked })
                }
                className="h-4 w-4 rounded text-emerald-600"
              />
              Require Aadhaar Card Verification Upload
            </label>
          </div>

          {/* Tiers Editor */}
          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Scholarship Waiver Tiers ({schConfig.tiers.length})
              </h4>
              <button
                type="button"
                onClick={() =>
                  setSchConfig({
                    ...schConfig,
                    tiers: [
                      ...schConfig.tiers,
                      {
                        id: `tier_${Date.now()}`,
                        name: 'Custom Support Tier',
                        waiverPct: 40,
                        maxAnnualIncome: 200000,
                        description: 'Tuition waiver for deserving students.',
                      },
                    ],
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Tier
              </button>
            </div>
            <div className="mt-3 space-y-2.5">
              {schConfig.tiers.map((tier, idx) => (
                <div
                  key={tier.id}
                  className="grid items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-12 dark:border-slate-800 dark:bg-slate-950/50"
                >
                  <input
                    type="text"
                    value={tier.name}
                    onChange={(e) =>
                      setSchConfig({
                        ...schConfig,
                        tiers: schConfig.tiers.map((x, i) =>
                          i === idx ? { ...x, name: e.target.value } : x
                        ),
                      })
                    }
                    placeholder="Tier Name"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold sm:col-span-3 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <div className="flex items-center gap-1 sm:col-span-2">
                    <input
                      type="number"
                      min={5}
                      max={100}
                      value={tier.waiverPct}
                      onChange={(e) =>
                        setSchConfig({
                          ...schConfig,
                          tiers: schConfig.tiers.map((x, i) =>
                            i === idx ? { ...x, waiverPct: Number(e.target.value) || 0 } : x
                          ),
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <span className="text-xs text-slate-500">%</span>
                  </div>
                  <div className="flex items-center gap-1 sm:col-span-2">
                    <span className="text-xs text-slate-500">≤₹</span>
                    <input
                      type="number"
                      min={0}
                      value={tier.maxAnnualIncome}
                      onChange={(e) =>
                        setSchConfig({
                          ...schConfig,
                          tiers: schConfig.tiers.map((x, i) =>
                            i === idx ? { ...x, maxAnnualIncome: Number(e.target.value) || 0 } : x
                          ),
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <input
                    type="text"
                    value={tier.description}
                    onChange={(e) =>
                      setSchConfig({
                        ...schConfig,
                        tiers: schConfig.tiers.map((x, i) =>
                          i === idx ? { ...x, description: e.target.value } : x
                        ),
                      })
                    }
                    placeholder="Short description"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-4 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  />
                  <div className="flex justify-end sm:col-span-1">
                    <button
                      type="button"
                      disabled={schConfig.tiers.length <= 1}
                      onClick={() =>
                        setSchConfig({
                          ...schConfig,
                          tiers: schConfig.tiers.filter((_, i) => i !== idx),
                        })
                      }
                      className="text-red-600 disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveScholarshipRules}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save & Publish Scholarship Criteria'}
            </button>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 4: PRICING PLANS, OFFERS & WHATSAPP CONTACT EDITOR           */}
      {/* ==================================================================== */}
      {subTab === 'pricing_plans' && pricingConfig && (
        <div className="space-y-5">
          {/* WhatsApp Numbers, Email & Promotional Offer Banner */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              WhatsApp Quick-Contact Numbers, Inquiry Email &amp; Offer Banner
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Updates the floating WhatsApp widget, plan inquiry buttons, contact page, and top offer banner across the app.
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Primary WhatsApp Number
                </label>
                <input
                  type="text"
                  value={pricingConfig.whatsappPrimary || ''}
                  onChange={(e) =>
                    setPricingConfig({ ...pricingConfig, whatsappPrimary: e.target.value })
                  }
                  placeholder="9036698144"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Secondary WhatsApp Number
                </label>
                <input
                  type="text"
                  value={pricingConfig.whatsappSecondary || ''}
                  onChange={(e) =>
                    setPricingConfig({ ...pricingConfig, whatsappSecondary: e.target.value })
                  }
                  placeholder="9916798144"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Official Inquiry Email
                </label>
                <input
                  type="email"
                  value={pricingConfig.inquiryEmail || ''}
                  onChange={(e) =>
                    setPricingConfig({ ...pricingConfig, inquiryEmail: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-900/50 dark:bg-amber-950/20">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                <input
                  type="checkbox"
                  checked={pricingConfig.offerBannerEnabled}
                  onChange={(e) =>
                    setPricingConfig({ ...pricingConfig, offerBannerEnabled: e.target.checked })
                  }
                  className="h-4 w-4 rounded text-emerald-600"
                />
                Show Pricing Offer Banner on Public Pricing Page
              </label>
              <div className="mt-3 grid gap-3 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Offer Banner Text
                  </label>
                  <input
                    type="text"
                    value={pricingConfig.offerBannerText}
                    onChange={(e) =>
                      setPricingConfig({ ...pricingConfig, offerBannerText: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Promo Code
                  </label>
                  <input
                    type="text"
                    value={pricingConfig.offerCode}
                    onChange={(e) =>
                      setPricingConfig({ ...pricingConfig, offerCode: e.target.value.toUpperCase() })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs uppercase text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Expiry Note
                  </label>
                  <input
                    type="text"
                    value={pricingConfig.offerExpiry}
                    onChange={(e) =>
                      setPricingConfig({ ...pricingConfig, offerExpiry: e.target.value })
                    }
                    placeholder="Valid till 31 Dec"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Pricing Plans List */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Plans &amp; Pricing Cards ({pricingConfig.plans.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Edit plan names, prices, strike-through discounts, offer badges, features, and free/paid flags.
                </p>
              </div>
              <button
                type="button"
                disabled={pricingConfig.plans.length >= 8}
                onClick={() =>
                  setPricingConfig({
                    ...pricingConfig,
                    plans: [
                      ...pricingConfig.plans,
                      {
                        id: `plan-${Date.now()}`,
                        name: 'New Plan',
                        note: 'For growing batches & institutions',
                        price: '₹1,999 / mo',
                        originalPrice: '₹2,999 / mo',
                        offerBadge: 'SPECIAL OFFER',
                        offerActive: true,
                        isFree: false,
                        highlighted: false,
                        features: ['Smart Whiteboard & Explain PPT', 'Attendance & Homework', 'Verified Certificates'],
                        cta: 'Get Plan on WhatsApp',
                        role: 'institute',
                      },
                    ],
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Plan
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {pricingConfig.plans.map((plan, idx) => (
                <div
                  key={plan.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50"
                >
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Plan #{idx + 1}: {plan.name}
                    </span>
                    <button
                      type="button"
                      disabled={pricingConfig.plans.length <= 1}
                      onClick={() =>
                        setPricingConfig({
                          ...pricingConfig,
                          plans: pricingConfig.plans.filter((_, i) => i !== idx),
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-40 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Plan Name
                      </label>
                      <input
                        type="text"
                        value={plan.name}
                        onChange={(e) => updatePricingPlanField(idx, 'name', e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Current Price
                      </label>
                      <input
                        type="text"
                        value={plan.price}
                        onChange={(e) => updatePricingPlanField(idx, 'price', e.target.value)}
                        placeholder="₹1,499 / mo"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Original Price (Strike-through)
                      </label>
                      <input
                        type="text"
                        value={plan.originalPrice}
                        onChange={(e) => updatePricingPlanField(idx, 'originalPrice', e.target.value)}
                        placeholder="₹2,499 / mo"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Offer Badge
                      </label>
                      <input
                        type="text"
                        value={plan.offerBadge}
                        onChange={(e) => updatePricingPlanField(idx, 'offerBadge', e.target.value)}
                        placeholder="40% OFF"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Short Description
                      </label>
                      <input
                        type="text"
                        value={plan.note}
                        onChange={(e) => updatePricingPlanField(idx, 'note', e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Button Text (CTA)
                      </label>
                      <input
                        type="text"
                        value={plan.cta}
                        onChange={(e) => updatePricingPlanField(idx, 'cta', e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-3 pt-4">
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={Boolean(plan.isFree)}
                          onChange={(e) => updatePricingPlanField(idx, 'isFree', e.target.checked)}
                          className="h-3.5 w-3.5 rounded text-emerald-600"
                        />
                        Free Plan
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={plan.highlighted}
                          onChange={(e) => updatePricingPlanField(idx, 'highlighted', e.target.checked)}
                          className="h-3.5 w-3.5 rounded text-blue-600"
                        />
                        Popular
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={plan.offerActive}
                          onChange={(e) => updatePricingPlanField(idx, 'offerActive', e.target.checked)}
                          className="h-3.5 w-3.5 rounded text-amber-600"
                        />
                        Show Offer
                      </label>
                    </div>
                  </div>

                  <div className="mt-3">
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Included Features (one per line)
                    </label>
                    <textarea
                      rows={3}
                      value={(plan.features || []).join('\n')}
                      onChange={(e) =>
                        updatePricingPlanField(
                          idx,
                          'features',
                          e.target.value.split('\n').map((line) => line.trimStart())
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={handleSavePricingPlans}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save & Publish Pricing & WhatsApp'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 5: FREE TRIAL / DEMO CLASSES SCHEDULE EDITOR                 */}
      {/* ==================================================================== */}
      {subTab === 'trial_classes' && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Free Live Trial &amp; Demo Classes Schedule ({trialSlots.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add, edit, or remove daily demo class sessions shown on the public Free Classes &amp; Trial Booking Calendar.
              </p>
            </div>
            <button
              type="button"
              disabled={trialSlots.length >= 12}
              onClick={() =>
                setTrialSlots((prev) => [
                  ...prev,
                  {
                    slotId: `trial-slot-${Date.now()}`,
                    title: 'New Free Live Demo Class',
                    timeLabel: '05:00 PM – 05:45 PM IST',
                    startHour: 17,
                    startMinute: 0,
                    durationMinutes: 45,
                    mode: 'online',
                    hostName: 'EDU by DeenJourney Faculty',
                    capacity: 20,
                    summary: 'Interactive free demo session for students and parents.',
                  },
                ])
              }
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Trial Class Slot
            </button>
          </div>

          <div className="space-y-3">
            {trialSlots.map((slot, idx) => (
              <div
                key={slot.slotId}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50"
              >
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Session #{idx + 1} · {slot.timeLabel}
                  </span>
                  <button
                    type="button"
                    disabled={trialSlots.length <= 1}
                    onClick={() => setTrialSlots((prev) => prev.filter((_, i) => i !== idx))}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-40 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Session Title
                    </label>
                    <input
                      type="text"
                      value={slot.title}
                      onChange={(e) =>
                        setTrialSlots((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x))
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Display Time Label
                    </label>
                    <input
                      type="text"
                      value={slot.timeLabel}
                      onChange={(e) =>
                        setTrialSlots((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, timeLabel: e.target.value } : x))
                        )
                      }
                      placeholder="10:00 AM – 10:45 AM IST"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Mode
                    </label>
                    <select
                      value={slot.mode}
                      onChange={(e) =>
                        setTrialSlots((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? { ...x, mode: e.target.value === 'offline' ? 'offline' : 'online' }
                              : x
                          )
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      <option value="online">Online Live</option>
                      <option value="offline">Offline Campus</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Host / Teacher Name
                    </label>
                    <input
                      type="text"
                      value={slot.hostName}
                      onChange={(e) =>
                        setTrialSlots((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, hostName: e.target.value } : x))
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Start Hour (0–23)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={slot.startHour}
                      onChange={(e) =>
                        setTrialSlots((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, startHour: Number(e.target.value) || 0 } : x
                          )
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Duration (mins)
                    </label>
                    <input
                      type="number"
                      min={15}
                      max={180}
                      value={slot.durationMinutes}
                      onChange={(e) =>
                        setTrialSlots((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? { ...x, durationMinutes: Number(e.target.value) || 45 }
                              : x
                          )
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Seat Capacity
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={slot.capacity}
                      onChange={(e) =>
                        setTrialSlots((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, capacity: Number(e.target.value) || 15 } : x
                          )
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="sm:col-span-2 lg:col-span-4">
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Session Description
                    </label>
                    <input
                      type="text"
                      value={slot.summary}
                      onChange={(e) =>
                        setTrialSlots((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, summary: e.target.value } : x))
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveTrialSlots}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save & Publish Trial Classes'}
            </button>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 6: HOME PAGE, ANNOUNCEMENTS, CONTACT & FOOTER CONTENT        */}
      {/* ==================================================================== */}
      {subTab === 'site_content' && siteContent && (
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Home Page, Announcement Bar, Contact Details &amp; Footer Text
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Edit the headlines, buttons, office address, support timings, and announcement bar displayed on the public site.
            </p>
          </div>

          {/* Top Announcement Banner */}
          <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 dark:border-blue-900/50 dark:bg-blue-950/20">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
              <input
                type="checkbox"
                checked={siteContent.announcementEnabled}
                onChange={(e) =>
                  setSiteContent({ ...siteContent, announcementEnabled: e.target.checked })
                }
                className="h-4 w-4 rounded text-blue-600"
              />
              Show Top Announcement Strip on Public Home Page
            </label>
            <input
              type="text"
              value={siteContent.announcementText}
              onChange={(e) =>
                setSiteContent({ ...siteContent, announcementText: e.target.value })
              }
              placeholder="Admissions Open · Free Demo Classes & Scholarships Available"
              className="mt-2.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          {/* Home Hero */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Home Page Eyebrow / Tagline
              </label>
              <input
                type="text"
                value={siteContent.heroEyebrow}
                onChange={(e) => setSiteContent({ ...siteContent, heroEyebrow: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Home Page Main Headline
              </label>
              <input
                type="text"
                value={siteContent.heroTitle}
                onChange={(e) => setSiteContent({ ...siteContent, heroTitle: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Home Page Description
              </label>
              <textarea
                rows={2}
                value={siteContent.heroSubtitle}
                onChange={(e) => setSiteContent({ ...siteContent, heroSubtitle: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Primary Button Text
              </label>
              <input
                type="text"
                value={siteContent.primaryCtaLabel}
                onChange={(e) =>
                  setSiteContent({ ...siteContent, primaryCtaLabel: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Secondary Button Text
              </label>
              <input
                type="text"
                value={siteContent.secondaryCtaLabel}
                onChange={(e) =>
                  setSiteContent({ ...siteContent, secondaryCtaLabel: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div className="sm:col-span-2 border-t border-slate-200 pt-3 dark:border-slate-800">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Free Classes, Contact Page &amp; Footer Copy
              </p>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Free Classes Page Heading
              </label>
              <input
                type="text"
                value={siteContent.freeClassesHeading}
                onChange={(e) =>
                  setSiteContent({ ...siteContent, freeClassesHeading: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Support Timings
              </label>
              <input
                type="text"
                value={siteContent.supportHours}
                onChange={(e) => setSiteContent({ ...siteContent, supportHours: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Free Classes Page Subtitle
              </label>
              <input
                type="text"
                value={siteContent.freeClassesSubtitle}
                onChange={(e) =>
                  setSiteContent({ ...siteContent, freeClassesSubtitle: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Office / Campus Address
              </label>
              <input
                type="text"
                value={siteContent.officeAddress}
                onChange={(e) => setSiteContent({ ...siteContent, officeAddress: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Footer Tagline
              </label>
              <input
                type="text"
                value={siteContent.footerTagline}
                onChange={(e) => setSiteContent({ ...siteContent, footerTagline: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveSiteContent}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save & Publish Website Content'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

