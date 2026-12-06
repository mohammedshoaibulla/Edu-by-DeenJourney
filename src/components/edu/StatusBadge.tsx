import React, { useId, useState } from 'react';
import { CheckCircle2, Clock, Info, ShieldAlert, UserCheck } from 'lucide-react';

export type AccountVerificationState = 'pending' | 'approved' | 'suspended';

export interface StatusBadgeProps {
  /**
   * Account or workflow verification state. Accepts canonical values ('pending', 'approved', 'suspended')
   * as well as common API aliases ('active' -> 'approved', 'rejected' -> 'suspended', 'waiting' -> 'pending').
   */
  status: AccountVerificationState | 'active' | 'rejected' | 'waiting' | string;
  /** Optional custom visible text label (defaults to "Pending", "Approved", or "Suspended"). */
  label?: string;
  /** Optional custom tooltip explanation describing what this state means. */
  tooltip?: string;
  /** Optional workflow stage used to automatically identify the responsible party when not explicitly provided. */
  workflowStage?: string;
  /** Optional role or entity type ('institute' | 'teacher' | 'student' | 'founder' | 'offer_letter'). */
  accountRole?: string;
  /** Explicit override naming which party is currently responsible for the next action. */
  responsibleParty?: string;
  /** Optional concise note explaining the specific next action expected from the responsible party. */
  nextAction?: string;
  /** Visual size of the badge. Defaults to 'sm'. */
  size?: 'sm' | 'md';
  /** Horizontal alignment of the tooltip popover relative to the badge. Defaults to 'center'. */
  tooltipAlign?: 'left' | 'center' | 'right';
  /** Whether to show the subtle info indicator icon signaling a tooltip is available. Defaults to true. */
  showTooltipIcon?: boolean;
  className?: string;
}

const STATE_CONFIG: Record<
  AccountVerificationState,
  {
    defaultLabel: string;
    defaultTitle: string;
    defaultExplanation: string;
    badgeClasses: string;
    iconClasses: string;
    Icon: React.FC<{ className?: string }>;
  }
> = {
  pending: {
    defaultLabel: 'Pending',
    defaultTitle: 'Pending · Awaiting Approval',
    defaultExplanation:
      'Verification is still in progress. Portal access or offer release remains paused until the required approval stages are completed.',
    badgeClasses:
      'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100/80 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/60',
    iconClasses: 'text-amber-600 dark:text-amber-400',
    Icon: Clock,
  },
  approved: {
    defaultLabel: 'Approved',
    defaultTitle: 'Approved · Verified & Active',
    defaultExplanation:
      'All required verification checks have been approved. Full portal access and linked workflow permissions are active.',
    badgeClasses:
      'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100/80 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/60',
    iconClasses: 'text-emerald-600 dark:text-emerald-400',
    Icon: CheckCircle2,
  },
  suspended: {
    defaultLabel: 'Suspended',
    defaultTitle: 'Suspended · Access Restricted',
    defaultExplanation:
      'Access or progression is paused because this request was rejected, suspended by an administrator, or its linked institution is not active.',
    badgeClasses:
      'border-red-200 bg-red-50 text-red-700 hover:bg-red-100/80 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/60',
    iconClasses: 'text-red-600 dark:text-red-400',
    Icon: ShieldAlert,
  },
};

export function normalizeVerificationState(raw: string): AccountVerificationState {
  const normalized = String(raw || '').trim().toLowerCase();
  if (normalized === 'approved' || normalized === 'active' || normalized === 'accepted') {
    return 'approved';
  }
  if (
    normalized === 'suspended' ||
    normalized === 'rejected' ||
    normalized === 'rejected_by_founder' ||
    normalized === 'declined' ||
    normalized === 'cancelled'
  ) {
    return 'suspended';
  }
  return 'pending';
}

function resolveWorkflowResponsibility(
  state: AccountVerificationState,
  workflowStage?: string,
  accountRole?: string
): { party: string; action: string } {
  const stage = String(workflowStage || '').trim().toLowerCase();
  const role = String(accountRole || '').trim().toLowerCase();

  if (role === 'offer_letter') {
    if (state === 'approved' || stage === 'accepted' || stage === 'approved') {
      return {
        party: 'Institution Admin',
        action: 'Hiring is complete. Manage monthly salary disbursements for this teacher.',
      };
    }
    if (stage === 'pending_teacher' || stage === 'teacher') {
      return {
        party: 'Independent Teacher',
        action: 'Review the Admin-approved Official Offer Letter and accept or decline.',
      };
    }
    if (stage === 'pending_founder' || stage === 'founder' || state === 'pending') {
      return {
        party: 'Founder / Platform Admin',
        action: 'Review salary terms and approve to release the Official Offer Letter.',
      };
    }
    if (stage === 'declined' || stage === 'rejected_by_founder') {
      return {
        party: 'Institution Admin',
        action: 'Review notes and submit a revised hiring offer if needed.',
      };
    }
    return {
      party: 'None (Offer Closed)',
      action: 'No further action is required for this offer.',
    };
  }

  if (state === 'approved') {
    return {
      party: 'None (Workflow Complete)',
      action: 'No approval action needed—the account holder can sign in normally.',
    };
  }

  if (state === 'pending') {
    if (stage === 'teacher') {
      return {
        party: 'Assigned Teacher (Stage 1)',
        action: 'Verify student details and issue the Approval Letter to the Institution.',
      };
    }
    if (stage === 'institute') {
      return {
        party: 'Institution Admin',
        action: 'Verify the uploaded Institution ID Card and forward to the Founder.',
      };
    }
    if (stage === 'founder' || stage === 'pending_founder') {
      return {
        party: 'Founder / Platform Admin',
        action: 'Complete final ID verification and activate portal access.',
      };
    }
    if (role === 'student') {
      return {
        party: 'Assigned Teacher → Institution → Founder',
        action: 'Awaiting completion of the 3-stage Student approval workflow.',
      };
    }
    if (role === 'teacher') {
      return {
        party: 'Institution Admin → Founder',
        action: 'Requires Institution approval first, followed by Founder activation.',
      };
    }
    if (role === 'institute') {
      return {
        party: 'Founder / Platform Admin',
        action: 'Review the Institution ID Card and approve campus registration.',
      };
    }
    return {
      party: 'Institution Admin / Founder',
      action: 'Review submitted verification documents to move this account forward.',
    };
  }

  // Suspended / Rejected
  if (role === 'institute') {
    return {
      party: 'Founder / Platform Admin',
      action: 'Re-approve the Institution to restore campus admin and linked faculty access.',
    };
  }
  return {
    party: 'Founder / Institution Admin',
    action: 'Review the rejection or suspension reason to reinstate or re-verify access.',
  };
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  label,
  tooltip,
  workflowStage,
  accountRole,
  responsibleParty,
  nextAction,
  size = 'sm',
  tooltipAlign = 'center',
  showTooltipIcon = true,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();

  const state = normalizeVerificationState(status);
  const config = STATE_CONFIG[state];
  const StatusIcon = config.Icon;

  const displayLabel = label || config.defaultLabel;
  const explanation = tooltip || config.defaultExplanation;
  const resolved = resolveWorkflowResponsibility(state, workflowStage, accountRole);
  const displayParty = responsibleParty || resolved.party;
  const displayNextAction = nextAction || resolved.action;

  const sizeClasses =
    size === 'md'
      ? 'px-3 py-1.5 text-xs gap-1.5'
      : 'px-2.5 py-1 text-[11px] gap-1.5';

  const iconSize = size === 'md' ? 'h-3.5 w-3.5' : 'h-3 w-3';

  const alignClasses =
    tooltipAlign === 'left'
      ? 'left-0'
      : tooltipAlign === 'right'
      ? 'right-0'
      : 'left-1/2 -translate-x-1/2';

  const arrowAlignClasses =
    tooltipAlign === 'left'
      ? 'left-4'
      : tooltipAlign === 'right'
      ? 'right-4'
      : 'left-1/2 -translate-x-1/2';

  return (
    <span
      className={`relative inline-flex items-center ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-describedby={open ? tooltipId : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
        }}
        className={`inline-flex items-center whitespace-nowrap rounded-md border font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${sizeClasses} ${config.badgeClasses}`}
      >
        <StatusIcon className={`${iconSize} shrink-0 ${config.iconClasses}`} aria-hidden="true" />
        <span>{displayLabel}</span>
        {showTooltipIcon && (
          <Info className="h-3 w-3 shrink-0 opacity-65" aria-hidden="true" />
        )}
      </button>

      <div
        id={tooltipId}
        role="tooltip"
        className={`pointer-events-none absolute bottom-full z-50 mb-2 w-72 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-3 text-left text-[11px] leading-relaxed text-slate-100 shadow-xl transition-all duration-150 dark:border-slate-300 dark:bg-white dark:text-slate-900 ${alignClasses} ${
          open ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0'
        }`}
      >
        <p className="font-semibold text-white dark:text-slate-950">{config.defaultTitle}</p>
        <p className="mt-1 text-slate-300 dark:text-slate-600">{explanation}</p>

        <div className="mt-2.5 border-t border-slate-700/80 pt-2 dark:border-slate-200">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            <UserCheck className="h-3 w-3 shrink-0 text-blue-400 dark:text-blue-600" aria-hidden="true" />
            <span>Next Action Responsible Party</span>
          </div>
          <p className="mt-0.5 font-semibold text-white dark:text-slate-950">{displayParty}</p>
          <p className="mt-0.5 text-slate-300 dark:text-slate-600">{displayNextAction}</p>
        </div>

        <span
          aria-hidden="true"
          className={`absolute top-full h-2 w-2 -translate-y-1 rotate-45 border-b border-r border-slate-700 bg-slate-900 dark:border-slate-300 dark:bg-white ${arrowAlignClasses}`}
        />
      </div>
    </span>
  );
};
