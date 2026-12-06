import React, { useState } from 'react';
import emptyClassroomsImg from '../../assets/images/empty_classrooms_onboarding_1796554738213.jpg';
import emptyOffersImg from '../../assets/images/empty_offers_onboarding_1796554739697.jpg';
import emptyHomeworkImg from '../../assets/images/empty_homework_onboarding_1796554740295.jpg';
import emptyApprovalsImg from '../../assets/images/empty_approvals_onboarding_1796554740963.jpg';
import emptyRecordsImg from '../../assets/images/empty_records_onboarding_1796554741836.jpg';

export type EmptyStateVariant =
  | 'classrooms'
  | 'offers'
  | 'homework'
  | 'approvals'
  | 'records'
  | 'search';

export interface EmptyStateIllustrationProps {
  variant: EmptyStateVariant;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  steps?: string[];
  compact?: boolean;
  borderless?: boolean;
  className?: string;
}

const VARIANT_ASSETS: Record<
  Exclude<EmptyStateVariant, 'search'>,
  { src: string; alt: string }
> = {
  classrooms: {
    src: emptyClassroomsImg,
    alt: 'Editorial illustration of an interactive classroom whiteboard, open study notebook, and live video frame',
  },
  offers: {
    src: emptyOffersImg,
    alt: 'Editorial illustration of a wax-sealed academic offer letter envelope beside a fountain pen and laurel branch',
  },
  homework: {
    src: emptyHomeworkImg,
    alt: 'Editorial illustration of stacked academic notebooks, a checklist clipboard, pencil, and ruler',
  },
  approvals: {
    src: emptyApprovalsImg,
    alt: 'Editorial illustration of a verification checkmark shield beside an organized credential folder',
  },
  records: {
    src: emptyRecordsImg,
    alt: 'Editorial illustration of an academic portfolio folder, calendar sheet, and video lesson card',
  },
};

const FallbackArtwork: React.FC<{ variant: EmptyStateVariant }> = ({ variant }) => {
  switch (variant) {
    case 'classrooms':
      return (
        <svg
          viewBox="0 0 240 180"
          className="h-full w-full"
          fill="none"
          aria-hidden="true"
        >
          <rect width="240" height="180" fill="#F8FAFC" />
          <path d="M40 144H200L212 158H28L40 144Z" fill="#E2E8F0" />
          <path d="M90 118L82 146H92L99 118H90Z" fill="#2563EB" />
          <path d="M150 118L158 146H148L141 118H150Z" fill="#2563EB" />
          <rect x="116" y="114" width="8" height="30" rx="2" fill="#0F2A66" />
          <rect x="64" y="48" width="112" height="72" rx="6" fill="#0F2A66" />
          <rect x="70" y="54" width="100" height="60" rx="3" fill="#FFFFFF" />
          <path d="M70 114L170 54V114H70Z" fill="#EFF6FF" />
          <rect x="148" y="34" width="54" height="38" rx="5" fill="#2563EB" />
          <rect x="152" y="40" width="46" height="24" rx="2" fill="#FFFFFF" />
          <circle cx="175" cy="68" r="2" fill="#FFFFFF" />
          <path d="M180 48L188 45V59L180 56V48Z" fill="#2563EB" />
          <rect x="166" y="46" width="14" height="12" rx="2" fill="#2563EB" />
          <path d="M142 132H192L196 146H138L142 132Z" fill="#0F2A66" />
          <path d="M145 130C155 127 162 128 167 132C172 128 179 127 189 130L191 143H143L145 130Z" fill="#FFFFFF" />
        </svg>
      );
    case 'offers':
      return (
        <svg
          viewBox="0 0 240 180"
          className="h-full w-full"
          fill="none"
          aria-hidden="true"
        >
          <rect width="240" height="180" fill="#F8FAFC" />
          <rect x="52" y="52" width="118" height="78" rx="6" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
          <path d="M54 55L111 98L168 55" stroke="#CBD5E1" strokeWidth="2" />
          <circle cx="111" cy="94" r="14" fill="#2563EB" />
          <circle cx="111" cy="94" r="9" fill="#0F2A66" />
          <rect x="150" y="48" width="14" height="84" rx="7" fill="#0F2A66" />
          <path d="M157 34L163 48H151L157 34Z" fill="#D97706" />
          <rect x="150" y="96" width="14" height="4" fill="#D97706" />
          <path d="M174 134C188 108 192 84 188 54" stroke="#D97706" strokeWidth="2.5" strokeLinecap="round" />
          <ellipse cx="182" cy="74" rx="5" ry="9" transform="rotate(-25 182 74)" fill="#2563EB" />
          <ellipse cx="195" cy="84" rx="5" ry="9" transform="rotate(30 195 84)" fill="#D97706" />
          <ellipse cx="180" cy="98" rx="5" ry="9" transform="rotate(-28 180 98)" fill="#2563EB" />
          <ellipse cx="192" cy="110" rx="5" ry="9" transform="rotate(28 192 110)" fill="#2563EB" />
        </svg>
      );
    case 'homework':
      return (
        <svg
          viewBox="0 0 240 180"
          className="h-full w-full"
          fill="none"
          aria-hidden="true"
        >
          <rect width="240" height="180" fill="#F8FAFC" />
          <rect x="46" y="88" width="84" height="52" rx="6" transform="rotate(-14 46 88)" fill="#10B981" />
          <rect x="52" y="72" width="84" height="52" rx="6" transform="rotate(-14 52 72)" fill="#2563EB" />
          <rect x="58" y="56" width="84" height="52" rx="6" transform="rotate(-14 58 56)" fill="#0F2A66" />
          <rect x="108" y="44" width="76" height="96" rx="8" fill="#FFFFFF" stroke="#0F2A66" strokeWidth="3" />
          <rect x="130" y="36" width="32" height="14" rx="4" fill="#94A3B8" />
          <rect x="122" y="66" width="12" height="12" rx="3" fill="#0F2A66" />
          <path d="M125 72L127.5 74.5L131.5 69.5" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="140" y="69" width="32" height="5" rx="2.5" fill="#CBD5E1" />
          <rect x="122" y="88" width="12" height="12" rx="3" fill="#2563EB" />
          <path d="M125 94L127.5 96.5L131.5 91.5" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="140" y="91" width="28" height="5" rx="2.5" fill="#CBD5E1" />
          <rect x="122" y="110" width="12" height="12" rx="3" fill="#10B981" />
          <rect x="140" y="113" width="24" height="5" rx="2.5" fill="#CBD5E1" />
        </svg>
      );
    case 'approvals':
      return (
        <svg
          viewBox="0 0 240 180"
          className="h-full w-full"
          fill="none"
          aria-hidden="true"
        >
          <rect width="240" height="180" fill="#F8FAFC" />
          <path d="M104 48H136L144 58H184C188 58 192 62 192 66V132C192 136 188 140 184 140H104C100 140 96 136 96 132V56C96 52 100 48 104 48Z" fill="#2563EB" />
          <rect x="108" y="66" width="72" height="14" rx="3" fill="#FFFFFF" />
          <path d="M84 44L118 58V94C118 118 102 133 84 142C66 133 50 118 50 94V58L84 44Z" fill="#0F2A66" />
          <path d="M84 53L110 64V94C110 112 98 124 84 132C70 124 58 112 58 94V64L84 53Z" fill="#FFFFFF" />
          <path d="M72 93L81 102L98 82" stroke="#059669" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'records':
      return (
        <svg
          viewBox="0 0 240 180"
          className="h-full w-full"
          fill="none"
          aria-hidden="true"
        >
          <rect width="240" height="180" fill="#F8FAFC" />
          <rect x="44" y="58" width="66" height="72" rx="6" fill="#2563EB" />
          <rect x="50" y="72" width="54" height="52" rx="3" fill="#FFFFFF" />
          <rect x="56" y="80" width="12" height="10" rx="2" fill="#CBD5E1" />
          <rect x="74" y="80" width="12" height="10" rx="2" fill="#93C5FD" />
          <rect x="56" y="96" width="12" height="10" rx="2" fill="#93C5FD" />
          <rect x="74" y="96" width="12" height="10" rx="2" fill="#CBD5E1" />
          <rect x="96" y="40" width="76" height="102" rx="8" fill="#0F2A66" />
          <path d="M126 36H142V76L134 68L126 76V36Z" fill="#38BDF8" />
          <rect x="148" y="96" width="52" height="36" rx="6" fill="#CBD5E1" />
          <path d="M170 106L184 114L170 122V106Z" fill="#2563EB" />
        </svg>
      );
    case 'search':
      return (
        <svg
          viewBox="0 0 240 180"
          className="h-full w-full"
          fill="none"
          aria-hidden="true"
        >
          <rect width="240" height="180" fill="#F8FAFC" />
          <rect x="48" y="38" width="108" height="104" rx="10" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
          <rect x="64" y="58" width="60" height="8" rx="4" fill="#E2E8F0" />
          <rect x="64" y="76" width="76" height="6" rx="3" fill="#E2E8F0" />
          <rect x="64" y="92" width="52" height="6" rx="3" fill="#E2E8F0" />
          <rect x="64" y="108" width="66" height="6" rx="3" fill="#E2E8F0" />
          <circle cx="152" cy="96" r="32" fill="#EFF6FF" stroke="#0F2A66" strokeWidth="6" />
          <circle cx="152" cy="96" r="18" fill="#FFFFFF" />
          <path d="M145 90L159 102M159 90L145 102" stroke="#2563EB" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M176 120L196 140" stroke="#0F2A66" strokeWidth="8" strokeLinecap="round" />
        </svg>
      );
  }
};

export const EmptyStateIllustration: React.FC<EmptyStateIllustrationProps> = ({
  variant,
  title,
  description,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
  steps,
  compact = false,
  borderless = false,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const asset = variant === 'search' ? null : VARIANT_ASSETS[variant];

  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${
        borderless
          ? compact
            ? 'px-4 py-6'
            : 'px-6 py-10'
          : compact
            ? 'rounded-xl border border-slate-200 bg-white px-5 py-7 dark:border-slate-800 dark:bg-slate-900'
            : 'rounded-xl border border-slate-200 bg-white px-6 py-10 sm:py-12 dark:border-slate-800 dark:bg-slate-900'
      } ${className}`}
    >
      <div
        className={`relative overflow-hidden rounded-xl border border-slate-200/80 bg-[#F8FAFC] dark:border-slate-700/80 dark:bg-slate-800/90 ${
          compact ? 'w-36 aspect-[4/3]' : 'w-48 sm:w-56 aspect-[4/3]'
        }`}
      >
        {asset && !imgFailed ? (
          <img
            src={asset.src}
            alt={asset.alt}
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-opacity duration-200 dark:brightness-95 dark:contrast-105"
          />
        ) : (
          <FallbackArtwork variant={variant} />
        )}
      </div>

      <h3
        className={`max-w-md text-balance font-semibold text-slate-900 dark:text-slate-100 ${
          compact ? 'mt-4 text-sm' : 'mt-5 text-base'
        }`}
      >
        {title}
      </h3>

      <p
        className={`mt-1.5 max-w-md leading-relaxed text-slate-500 dark:text-slate-400 ${
          compact ? 'text-xs' : 'text-sm'
        }`}
      >
        {description}
      </p>

      {steps && steps.length > 0 && (
        <ol className="mt-4 grid w-full max-w-xl gap-2 text-left sm:grid-cols-3">
          {steps.map((step, index) => (
            <li
              key={step}
              className="rounded-lg border border-slate-200/80 bg-slate-50/80 px-3 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300"
            >
              <span className="block font-mono text-[11px] font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                0{index + 1}.
              </span>
              <span className="mt-0.5 block leading-snug">{step}</span>
            </li>
          ))}
        </ol>
      )}

      {(actionLabel || secondaryActionLabel) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="inline-flex items-center justify-center whitespace-nowrap rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:bg-blue-600 dark:hover:bg-blue-700 dark:focus-visible:ring-offset-slate-900"
            >
              {actionLabel}
            </button>
          )}
          {secondaryActionLabel && onSecondaryAction && (
            <button
              type="button"
              onClick={onSecondaryAction}
              className="inline-flex items-center justify-center whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:focus-visible:ring-offset-slate-900"
            >
              {secondaryActionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
