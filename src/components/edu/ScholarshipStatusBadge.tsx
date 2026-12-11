import React from 'react';
import {
  CheckCircle2,
  Clock,
  ShieldCheck,
  AlertCircle,
  XCircle,
  ShieldAlert,
} from 'lucide-react';
import type { NadakacheriVerifyStatus, ScholarshipStatus } from '../../types';

interface ScholarshipStatusBadgeProps {
  status: ScholarshipStatus;
  size?: 'sm' | 'md';
  showIcon?: boolean;
  className?: string;
}

const STATUS_META: Record<
  ScholarshipStatus,
  {
    label: string;
    pillClass: string;
    dotCore: string;
    dotPing?: string;
    pulseCore?: boolean;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  approved: {
    label: 'Approved',
    pillClass:
      'bg-emerald-50 text-emerald-800 border-emerald-200/90 shadow-[0_0_0_1px_rgba(16,185,129,0.08)] hover:bg-emerald-100/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/80',
    dotCore: 'bg-emerald-500 dark:bg-emerald-400',
    dotPing: 'bg-emerald-400',
    Icon: CheckCircle2,
  },
  nadakacheri_verifying: {
    label: 'Nadakacheri Verifying',
    pillClass:
      'bg-blue-50 text-blue-800 border-blue-200/90 shadow-[0_0_0_1px_rgba(59,130,246,0.08)] hover:bg-blue-100/80 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/80',
    dotCore: 'bg-blue-500 dark:bg-blue-400',
    dotPing: 'bg-blue-400',
    Icon: ShieldCheck,
  },
  pending: {
    label: 'Pending Review',
    pillClass:
      'bg-amber-50 text-amber-800 border-amber-200/90 shadow-[0_0_0_1px_rgba(245,158,11,0.08)] hover:bg-amber-100/80 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/80',
    dotCore: 'bg-amber-500 dark:bg-amber-400',
    pulseCore: true,
    Icon: Clock,
  },
  info_requested: {
    label: 'Info Requested',
    pillClass:
      'bg-indigo-50 text-indigo-800 border-indigo-200/90 shadow-[0_0_0_1px_rgba(99,102,241,0.08)] hover:bg-indigo-100/80 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/80',
    dotCore: 'bg-indigo-500 dark:bg-indigo-400',
    pulseCore: true,
    Icon: AlertCircle,
  },
  rejected: {
    label: 'Rejected',
    pillClass:
      'bg-rose-50 text-rose-800 border-rose-200/90 hover:bg-rose-100/70 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/80',
    dotCore: 'bg-rose-500 dark:bg-rose-400',
    Icon: XCircle,
  },
};

export const ScholarshipStatusBadge: React.FC<ScholarshipStatusBadgeProps> = ({
  status,
  size = 'sm',
  showIcon = true,
  className = '',
}) => {
  const meta = STATUS_META[status] || STATUS_META.pending;
  const { Icon } = meta;
  const sizeClasses =
    size === 'md'
      ? 'px-3 py-1 text-xs gap-1.5'
      : 'px-2.5 py-0.5 text-[11px] gap-1.5';

  return (
    <span
      className={`inline-flex items-center rounded-full border font-semibold whitespace-nowrap select-none transition-all duration-300 ease-out hover:scale-[1.02] ${meta.pillClass} ${sizeClasses} ${className}`}
    >
      <span className="relative flex h-2 w-2 shrink-0 items-center justify-center">
        {meta.dotPing && (
          <span
            className={`absolute inline-flex h-full w-full rounded-full opacity-65 animate-ping ${meta.dotPing}`}
            style={{ animationDuration: status === 'approved' ? '2.6s' : '1.6s' }}
          />
        )}
        <span
          className={`relative inline-flex h-1.5 w-1.5 rounded-full transition-colors duration-300 ${meta.dotCore} ${
            meta.pulseCore ? 'animate-pulse' : ''
          }`}
        />
      </span>
      {showIcon && <Icon className={size === 'md' ? 'w-3.5 h-3.5 shrink-0' : 'w-3 h-3 shrink-0'} />}
      <span>{meta.label}</span>
    </span>
  );
};

interface NadakacheriStatusChipProps {
  status: NadakacheriVerifyStatus;
  className?: string;
}

const NADA_META: Record<
  NadakacheriVerifyStatus,
  {
    label: string;
    chipClass: string;
    dotClass: string;
    animatePing?: boolean;
    animatePulse?: boolean;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  verified: {
    label: 'Nadakacheri Verified',
    chipClass:
      'bg-emerald-50/90 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/80',
    dotClass: 'bg-emerald-500 dark:bg-emerald-400',
    animatePing: true,
    Icon: ShieldCheck,
  },
  pending: {
    label: 'Nadakacheri Pending',
    chipClass:
      'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800/80 dark:text-slate-300 dark:border-slate-700',
    dotClass: 'bg-amber-400',
    animatePulse: true,
    Icon: Clock,
  },
  mismatch: {
    label: 'Nadakacheri Mismatch',
    chipClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/80',
    dotClass: 'bg-rose-500 dark:bg-rose-400',
    Icon: ShieldAlert,
  },
};

export const NadakacheriStatusChip: React.FC<NadakacheriStatusChipProps> = ({
  status,
  className = '',
}) => {
  const meta = NADA_META[status] || NADA_META.pending;
  const { Icon } = meta;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap transition-all duration-300 ease-out ${meta.chipClass} ${className}`}
    >
      <span className="relative flex h-1.5 w-1.5 shrink-0 items-center justify-center">
        {meta.animatePing && (
          <span
            className={`absolute inline-flex h-2.5 w-2.5 rounded-full opacity-45 animate-ping ${meta.dotClass}`}
            style={{ animationDuration: '2.8s' }}
          />
        )}
        <span
          className={`relative inline-flex h-1.5 w-1.5 rounded-full ${meta.dotClass} ${
            meta.animatePulse ? 'animate-pulse' : ''
          }`}
        />
      </span>
      <Icon className="w-3 h-3 shrink-0" />
      <span>{meta.label}</span>
    </span>
  );
};
