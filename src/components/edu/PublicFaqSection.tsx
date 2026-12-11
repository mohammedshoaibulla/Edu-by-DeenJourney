import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, Search } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { PublicFaqActionView, PublicFaqCategory, PublicFaqItem } from '../../types';

export type FaqCategoryFilter = 'all' | PublicFaqCategory;

const FALLBACK_FAQ_ITEMS: PublicFaqItem[] = [
  {
    id: 'course-modes',
    category: 'courses',
    categoryLabel: 'Courses & Teaching',
    question: 'Does EDU by DeenJourney support both online and offline classroom courses?',
    answer:
      'Yes. Institutions and teachers can run fully Online classes (with Google Meet video links and live collaborative boards), fully Offline campus classes (with physical room numbers, batch timings, and fullscreen Smart Board mode for projectors or interactive displays), or a Hybrid combination of both under one unified platform.',
  },
  {
    id: 'scholarship-nadakacheri',
    category: 'scholarships',
    categoryLabel: 'Scholarships & Fees',
    question: 'How can middle-class students apply for a Founder Scholarship?',
    answer:
      'Deserving middle-class students can apply online through the Scholarships page by submitting their valid Income & Caste Certificate (with Nadakacheri RD Number) and Aadhaar Card copy. Our Founder personally verifies the RD Number on the official Nadakacheri portal and approves 25% to 100% tuition fee scholarships.',
    action: {
      label: 'Apply for Scholarship',
      targetView: 'scholarships',
    },
  },
];

const CATEGORY_TABS: { id: FaqCategoryFilter; label: string }[] = [
  { id: 'all', label: 'All Topics' },
  { id: 'courses', label: 'Courses & Teaching' },
  { id: 'schedules', label: 'Schedules & Attendance' },
  { id: 'certificates', label: 'Certificates & ID Cards' },
  { id: 'scholarships', label: 'Scholarships & Fees' },
];

interface PublicFaqSectionProps {
  onNavigate?: (view: PublicFaqActionView) => void;
}

export const PublicFaqSection: React.FC<PublicFaqSectionProps> = ({ onNavigate }) => {
  const [items, setItems] = useState<PublicFaqItem[]>(FALLBACK_FAQ_ITEMS);
  const [category, setCategory] = useState<FaqCategoryFilter>('all');
  const [query, setQuery] = useState('');
  const [openIds, setOpenIds] = useState<string[]>([FALLBACK_FAQ_ITEMS[0].id]);

  useEffect(() => {
    let active = true;
    apiFetch<{ items: PublicFaqItem[] }>('/api/public/faqs')
      .then((res) => {
        if (!active || !Array.isArray(res?.items) || res.items.length === 0) return;
        setItems(res.items);
        setOpenIds((prev) =>
          prev.some((id) => res.items.some((i) => i.id === id)) ? prev : [res.items[0].id]
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q) ||
        item.categoryLabel.toLowerCase().includes(q)
      );
    });
  }, [items, category, query]);

  const toggleItem = (id: string) => {
    setOpenIds((prev) =>
      prev.includes(id) ? prev.filter((existing) => existing !== id) : [...prev, id]
    );
  };

  const allExpanded =
    filteredItems.length > 0 && filteredItems.every((item) => openIds.includes(item.id));

  const handleToggleAll = () => {
    if (allExpanded) {
      setOpenIds([]);
    } else {
      setOpenIds(filteredItems.map((item) => item.id));
    }
  };

  return (
    <section
      id="faq"
      aria-labelledby="public-faq-heading"
      className="mt-2 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Section Header */}
      <div className="flex flex-col gap-4 border-b border-slate-100 pb-6 lg:flex-row lg:items-end lg:justify-between dark:border-slate-800">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
            Frequently Asked Questions
          </p>
          <h2
            id="public-faq-heading"
            className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 text-balance sm:text-3xl dark:text-white"
          >
            Answers about courses, schedules, scholarships &amp; certificates
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Clear details on how online and offline batches work, how schedules and attendance are
            managed, how middle-class scholarships are verified, and how certificates are issued.
          </p>
        </div>

        <div className="w-full lg:w-72">
          <label htmlFor="public-faq-search" className="sr-only">
            Search frequently asked questions
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="public-faq-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search courses, fees, scholarships..."
              className="w-full rounded-lg border border-slate-300 bg-slate-50/70 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:focus:bg-slate-800"
            />
          </div>
        </div>
      </div>

      {/* Category Controls & Expand Toggle */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter FAQ by topic"
          className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80"
        >
          {CATEGORY_TABS.map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(tab.id)}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-mono tabular-nums">
            {filteredItems.length} {filteredItems.length === 1 ? 'question' : 'questions'}
          </span>
          {filteredItems.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={handleToggleAll}
                className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                {allExpanded ? 'Collapse all' : 'Expand all'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Accordion List */}
      {filteredItems.length === 0 ? (
        <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50/70 px-6 py-10 text-center dark:border-slate-800 dark:bg-slate-950/50">
          <p className="text-sm font-medium text-slate-900 dark:text-white">
            No matching questions found
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Try clearing your search or switching to All Topics.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setCategory('all');
            }}
            className="mt-3 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="mt-4 divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {filteredItems.map((item) => {
            const isOpen = openIds.includes(item.id);
            const panelId = `faq-panel-${item.id}`;
            const buttonId = `faq-trigger-${item.id}`;
            return (
              <div key={item.id} className="py-1">
                <h3>
                  <button
                    id={buttonId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => toggleItem(item.id)}
                    className="flex min-h-[52px] w-full items-center justify-between gap-4 py-3.5 text-left transition-colors hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:hover:text-blue-400"
                  >
                    <span className="min-w-0">
                      {category === 'all' && (
                        <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {item.categoryLabel}
                        </span>
                      )}
                      <span className="mt-0.5 block text-sm font-semibold text-slate-900 sm:text-[15px] dark:text-white">
                        {item.question}
                      </span>
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-150 dark:text-slate-400 ${
                        isOpen ? 'rotate-180 text-blue-600 dark:text-blue-400' : ''
                      }`}
                    />
                  </button>
                </h3>
                {isOpen && (
                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={buttonId}
                    className="pb-4 pr-6 text-sm leading-relaxed text-slate-600 dark:text-slate-300"
                  >
                    <p>{item.answer}</p>
                    {item.action && onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate(item.action!.targetView)}
                        className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {item.action.label}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Quiet Footer Action */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        <span>
          Still have questions about courses, scholarships, or custom school setups?
        </span>
        {onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate('contact')}
            className="inline-flex items-center gap-1 font-semibold text-slate-900 hover:text-blue-600 dark:text-white dark:hover:text-blue-400"
          >
            Contact our team
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </section>
  );
};
