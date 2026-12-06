import React from 'react';

export const BRAND_NAME = 'EDU by DeenJourney';
export const BRAND_TAGLINE = 'Learn · Teach · Inspire · Grow';
export const BRAND_LOGO_SRC =
  '/assets/aistudio/file_00000000e0608210b69d6bd3b2da59b0_fc513d8f.png';

interface BrandLogoProps {
  /** Compact sizes for navbars/sidebars, or larger for print letterheads & hero headers. */
  size?: 'xs' | 'sm' | 'md' | 'lg';
  /** Optional subtitle shown beside or beneath the logo (e.g., "Founder Console", "Teacher Workspace"). */
  subtitle?: string;
  /** Optional stacked layout (logo on top, subtitle below) for sidebars or letterheads. */
  stacked?: boolean;
  className?: string;
}

const HEIGHT_CLASS: Record<'xs' | 'sm' | 'md' | 'lg', string> = {
  xs: 'h-7',
  sm: 'h-9',
  md: 'h-11',
  lg: 'h-14',
};

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'sm',
  subtitle,
  stacked = false,
  className = '',
}) => {
  return (
    <div
      className={`inline-flex shrink-0 ${
        stacked ? 'flex-col items-start gap-1' : 'items-center gap-2.5'
      } ${className}`}
    >
      <span className="inline-flex shrink-0 items-center rounded-lg bg-white px-2 py-0.5 dark:ring-1 dark:ring-slate-700/80 print:rounded-none print:px-0 print:py-0">
        <img
          src={BRAND_LOGO_SRC}
          alt={BRAND_NAME}
          className={`${HEIGHT_CLASS[size]} w-auto select-none object-contain`}
        />
      </span>
      {subtitle && (
        <span className="text-[11px] font-medium leading-tight text-slate-500 dark:text-slate-400">
          {subtitle}
        </span>
      )}
    </div>
  );
};
