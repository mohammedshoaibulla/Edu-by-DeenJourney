import React, { useState } from 'react';
import { Lock, Receipt, ShieldCheck } from 'lucide-react';
import { AdaptiveDashboardShell, type AdaptiveNavItem } from './edu/AdaptiveDashboardShell';
import { FeeManagementPanel } from './edu/FeeManagementPanel';
import { PrivacyPolicyContent } from './edu/PrivacyPolicyView';
import type { AuthUser } from '../types';

interface FeeAdminDashboardProps {
  user: AuthUser;
  darkMode: boolean;
  onToggleDark: () => void;
  onExploreWebsite: (view?: string) => void;
  onLogout: () => void;
}

type FeeAdminTab = 'fees' | 'privacy';

export const FeeAdminDashboard: React.FC<FeeAdminDashboardProps> = ({
  user,
  darkMode,
  onToggleDark,
  onExploreWebsite,
  onLogout,
}) => {
  const [tab, setTab] = useState<FeeAdminTab>('fees');

  const navItems: AdaptiveNavItem<FeeAdminTab>[] = [
    { id: 'fees', label: 'Fee Collection & Receipts', shortLabel: 'Fees', icon: Receipt },
    { id: 'privacy', label: 'Privacy & Governance', shortLabel: 'Policy', icon: ShieldCheck },
  ];

  return (
    <AdaptiveDashboardShell
      portalSubtitle={
        user.instituteName ? `${user.instituteName} · Fee Admin` : 'Institute Fee Admin'
      }
      navItems={navItems}
      primaryPhoneTabIds={['fees', 'privacy']}
      activeTab={tab}
      onSelectTab={setTab}
      headerSubtitle="Authorized strictly for student fee collection and official receipts"
      sidebarFooter={
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">{user.name}</p>
          <p className="truncate text-slate-500">{user.email}</p>
          <p className="mt-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
            Fee Collector Only (Restricted)
          </p>
        </div>
      }
      darkMode={darkMode}
      onToggleDark={onToggleDark}
      onExploreWebsite={() => onExploreWebsite()}
      onLogout={onLogout}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-blue-950 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-100">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
            <span>
              <strong>Restricted Fee Collector Access:</strong> Your account is authorized exclusively for collecting student fees, generating invoices, and issuing official receipts for{' '}
              <strong>{user.instituteName || 'your institution'}</strong>.
            </span>
          </div>
        </div>

        {tab === 'fees' ? (
          <FeeManagementPanel role="fee_admin" />
        ) : (
          <PrivacyPolicyContent compact />
        )}
      </div>
    </AdaptiveDashboardShell>
  );
};
