import React, { useEffect, useState } from 'react';
import {
  Activity,
  Award,
  BadgeCheck,
  Briefcase,
  Building2,
  Calculator,
  Calendar,
  Compass,
  ExternalLink,
  FileSpreadsheet,
  Film,
  Globe,
  GraduationCap,
  HelpCircle,
  LogOut,
  Mail,
  MessageCircle,
  Moon,
  Play,
  Plus,
  Receipt,
  Save,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Tag,
  Trash2,
  UserCheck,
  Users,
  Video,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useEscapeKey } from '../lib/keyboardShortcuts';
import { FormBuilder } from './FormBuilder';
import { NotificationsBell } from './NotificationsBell';
import { PrivacyAuditPanel } from './edu/PrivacyAuditPanel';
import { PrivacyPolicyContent } from './edu/PrivacyPolicyView';
import { ConductGovernancePanel } from './edu/ConductGovernancePanel';
import { FeeManagementPanel } from './edu/FeeManagementPanel';
import { ReportCardsCertificatesPanel } from './edu/ReportCardsCertificatesPanel';
import { LoginApprovalsPanel } from './edu/LoginApprovalsPanel';
import { TeacherHiringPanel } from './edu/TeacherHiringPanel';
import { AdminBillingCredentialsStudio } from './edu/AdminBillingCredentialsStudio';
import { FounderSiteCmsPanel } from './edu/FounderSiteCmsPanel';
import { FounderScholarshipsPanel } from './edu/FounderScholarshipsPanel';
import {
  buildEmailUrl,
  buildWhatsAppUrl,
  DEFAULT_INQUIRY_EMAIL,
  DEFAULT_WHATSAPP_PRIMARY,
  DEFAULT_WHATSAPP_SECONDARY,
  isPlanFree,
} from './edu/PlanContactModal';
import { StatusBadge } from './edu/StatusBadge';
import {
  DashboardSearchBar,
  matchesSearchQuery,
  type DashboardSearchItem,
} from './edu/DashboardSearchBar';
import { EmptyStateIllustration } from './edu/EmptyStateIllustration';
import { AdaptiveDashboardShell, type AdaptiveNavItem } from './edu/AdaptiveDashboardShell';
import { BrandLogo } from './BrandLogo';
import type {
  AuthUser,
  Classroom,
  FounderCmsSubTab,
  Institute,
  LoginApprovalRequest,
  PlanInquiry,
  PricingConfig,
  PricingPlanConfig,
  RecordingEntry,
  TeacherHiringOffer,
  UserRole,
} from '../types';

interface FounderDashboardProps {
  user: AuthUser;
  darkMode: boolean;
  onToggleDark: () => void;
  onOpenClassroom: (classroom: Classroom) => void;
  onExploreWebsite: (view?: string) => void;
  onLogout: () => void;
  initialCmsSubTab?: FounderCmsSubTab | null;
  onClearCmsTarget?: () => void;
}

type FounderTab =
  | 'overview'
  | 'approvals'
  | 'conduct'
  | 'hiring'
  | 'institutes'
  | 'billing_credentials'
  | 'pricing'
  | 'site_cms'
  | 'scholarships'
  | 'fees'
  | 'report_cards'
  | 'forms'
  | 'users'
  | 'classrooms'
  | 'audit'
  | 'settings'
  | 'contacts';

export const FounderDashboard: React.FC<FounderDashboardProps> = ({
  user,
  darkMode,
  onToggleDark,
  onOpenClassroom,
  onExploreWebsite,
  onLogout,
  initialCmsSubTab,
  onClearCmsTarget,
}) => {
  const [tab, setTab] = useState<FounderTab>(initialCmsSubTab ? 'site_cms' : 'overview');
  const [cmsSubTab, setCmsSubTab] = useState<FounderCmsSubTab>(
    initialCmsSubTab || 'scholarship_rules'
  );

  useEffect(() => {
    if (initialCmsSubTab) {
      setCmsSubTab(initialCmsSubTab);
      setTab('site_cms');
      onClearCmsTarget?.();
    }
  }, [initialCmsSubTab, onClearCmsTarget]);

  const openCmsEditor = (target: FounderCmsSubTab) => {
    setCmsSubTab(target);
    setTab('site_cms');
  };
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [aiByAction, setAiByAction] = useState<{ action: string; count: number }[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [contacts, setContacts] = useState<any[]>([]);
  const [institutes, setInstitutes] = useState<Institute[]>([]);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [recordings, setRecordings] = useState<RecordingEntry[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<LoginApprovalRequest[]>([]);
  const [pendingOffers, setPendingOffers] = useState<TeacherHiringOffer[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeVideo, setActiveVideo] = useState<RecordingEntry | null>(null);

  useEscapeKey(Boolean(activeVideo), () => setActiveVideo(null));
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Editable Pricing & Offers state
  const [pricing, setPricing] = useState<PricingConfig>({
    offerBannerEnabled: false,
    offerBannerText: 'Limited-Time Offer — Special Discount on Institute & Academy Plans!',
    offerCode: 'DESK40',
    offerExpiry: '',
    whatsappPrimary: DEFAULT_WHATSAPP_PRIMARY,
    whatsappSecondary: DEFAULT_WHATSAPP_SECONDARY,
    inquiryEmail: DEFAULT_INQUIRY_EMAIL,
    plans: [],
  });
  const [savingPricing, setSavingPricing] = useState(false);
  const [planInquiries, setPlanInquiries] = useState<PlanInquiry[]>([]);
  const [pendingScholarshipsCount, setPendingScholarshipsCount] = useState(0);
  const [inquiryInstMap, setInquiryInstMap] = useState<Record<string, string>>({});
  const [inquiryPlanMap, setInquiryPlanMap] = useState<Record<string, string>>({});

  const loadAll = async () => {
    setError('');
    try {
      const [an, inst, usr, cls, rec, prc, appRes, ofrRes, inqRes, schRes] = await Promise.all([
        apiFetch<any>('/api/founder/analytics'),
        apiFetch<{ institutes: Institute[] }>('/api/founder/institutes'),
        apiFetch<{ users: AuthUser[] }>('/api/founder/users'),
        apiFetch<{ classrooms: Classroom[] }>('/api/classrooms'),
        apiFetch<{ recordings: RecordingEntry[] }>('/api/recordings'),
        apiFetch<{ pricing: PricingConfig }>('/api/public/pricing'),
        apiFetch<{ requests: LoginApprovalRequest[] }>('/api/approvals').catch(() => ({ requests: [] })),
        apiFetch<{ offers: TeacherHiringOffer[] }>('/api/hiring/offers').catch(() => ({ offers: [] })),
        apiFetch<{ inquiries: PlanInquiry[] }>('/api/founder/plan-inquiries').catch(() => ({ inquiries: [] })),
        apiFetch<{ applications: { status: string }[] }>('/api/founder/scholarships').catch(() => ({
          applications: [],
        })),
      ]);
      setCounts(an.counts || {});
      setAiByAction(an.aiByAction || []);
      setSettings(an.settings || {});
      setContacts(an.contacts || []);
      setInstitutes(inst.institutes || []);
      setUsers(usr.users || []);
      setClassrooms(cls.classrooms || []);
      setRecordings(rec.recordings || []);
      setPendingApprovals(
        (appRes.requests || []).filter((r) => r.currentStage !== 'approved' && r.currentStage !== 'rejected')
      );
      setPendingOffers(
        (ofrRes.offers || []).filter((o) => o.status === 'pending_founder')
      );
      setPlanInquiries(inqRes.inquiries || []);
      setPendingScholarshipsCount(
        (schRes.applications || []).filter(
          (s) => s.status === 'pending' || s.status === 'nadakacheri_verifying'
        ).length
      );
      if (prc?.pricing) setPricing(prc.pricing);
    } catch (err: any) {
      setError(err?.message || 'Unable to load platform analytics.');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const updateInstitute = async (
    id: string,
    patch: { status?: string; plan?: string; aiDailyLimit?: number; suspensionReason?: string }
  ) => {
    try {
      await apiFetch(`/api/founder/institutes/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setNotice('Institute updated.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Update failed.');
    }
  };

  const updateUser = async (id: string, patch: { status?: string; role?: string }) => {
    try {
      await apiFetch(`/api/founder/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setNotice('User permissions updated.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'User update failed.');
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/founder/settings', {
        method: 'PATCH',
        body: JSON.stringify(settings),
      });
      setNotice('Platform settings & AI API limits saved.');
    } catch (err: any) {
      setError(err?.message || 'Could not save settings.');
    }
  };

  const updatePlanField = <K extends keyof PricingPlanConfig>(
    index: number,
    field: K,
    value: PricingPlanConfig[K]
  ) => {
    setPricing((prev) => ({
      ...prev,
      plans: prev.plans.map((p, i) => (i === index ? { ...p, [field]: value } : p)),
    }));
  };

  const handleAddPlan = () => {
    if (pricing.plans.length >= 8) {
      setError('Maximum 8 pricing plans allowed.');
      return;
    }
    setPricing((prev) => ({
      ...prev,
      plans: [
        ...prev.plans,
        {
          id: `plan-${Date.now()}`,
          name: 'New Plan',
          note: 'For growing institutes',
          price: '$29 / mo',
          originalPrice: '$49 / mo',
          offerBadge: '40% OFF',
          offerActive: true,
          isFree: false,
          highlighted: false,
          features: ['Smart Whiteboard & Explain PPT', 'AI Classroom Assistant', 'Attendance & Homework'],
          cta: 'Get Plan on WhatsApp',
          role: 'institute',
        },
      ],
    }));
  };

  const handleUpdatePlanInquiry = async (
    inquiryId: string,
    payload: {
      status?: 'pending' | 'contacted' | 'activated' | 'closed';
      assignPlan?: string;
      assignInstituteId?: string;
      founderNotes?: string;
    }
  ) => {
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/founder/plan-inquiries/${encodeURIComponent(inquiryId)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setNotice(
        payload.assignPlan
          ? `Plan (${payload.assignPlan.toUpperCase()}) activated for institute and inquiry marked Activated!`
          : 'Plan inquiry status updated.'
      );
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Could not update plan inquiry.');
    }
  };

  const handleRemovePlan = (index: number) => {
    if (pricing.plans.length <= 1) {
      setError('At least one pricing plan is required.');
      return;
    }
    setPricing((prev) => ({
      ...prev,
      plans: prev.plans.filter((_, i) => i !== index),
    }));
  };

  const handleSavePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPricing(true);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ pricing: PricingConfig }>('/api/founder/pricing', {
        method: 'PUT',
        body: JSON.stringify(pricing),
      });
      if (res.pricing) setPricing(res.pricing);
      setNotice('Pricing plans, WhatsApp numbers & offers published live to the website!');
    } catch (err: any) {
      setError(err?.message || 'Could not save pricing plans.');
    } finally {
      setSavingPricing(false);
    }
  };

  const pendingPlanInquiriesCount = planInquiries.filter((q) => q.status === 'pending').length;

  const navItems: AdaptiveNavItem<FounderTab>[] = [
    { id: 'overview', label: 'Overview & Analytics', shortLabel: 'Overview', icon: Activity },
    {
      id: 'site_cms',
      label: 'Edit Everything (App CMS)',
      shortLabel: 'Edit App',
      icon: SlidersHorizontal,
    },
    {
      id: 'scholarships',
      label: 'Scholarships & Nadakacheri',
      shortLabel: 'Scholarships',
      icon: GraduationCap,
      badgeCount: pendingScholarshipsCount,
    },
    {
      id: 'pricing',
      label: 'Pricing, WhatsApp & Requests',
      shortLabel: 'Pricing',
      icon: Tag,
      badgeCount: pendingPlanInquiriesCount,
    },
    {
      id: 'approvals',
      label: 'Login Approvals & ID Cards',
      shortLabel: 'Approvals',
      icon: UserCheck,
      badgeCount: pendingApprovals.length,
    },
    {
      id: 'conduct',
      label: 'Conduct & Suspensions',
      shortLabel: 'Conduct',
      icon: ShieldAlert,
    },
    {
      id: 'hiring',
      label: 'Teacher Hiring Offers',
      shortLabel: 'Offers',
      icon: Briefcase,
      badgeCount: pendingOffers.length,
    },
    { id: 'institutes', label: 'Institutes & Plans', shortLabel: 'Institutes', icon: Building2 },
    { id: 'billing_credentials', label: 'Plan Billing, Certs & ID Cards', shortLabel: 'Billing & IDs', icon: BadgeCheck },
    { id: 'fees', label: 'Fees & Revenue', shortLabel: 'Fees', icon: Receipt },
    { id: 'report_cards', label: 'Report Cards & Certs', shortLabel: 'Reports', icon: Award },
    { id: 'forms', label: 'Custom Form Builder', shortLabel: 'Forms', icon: FileSpreadsheet },
    { id: 'users', label: 'Users & Permissions', shortLabel: 'Users', icon: Users },
    { id: 'classrooms', label: 'Classrooms & Recordings', shortLabel: 'Classes', icon: Video },
    { id: 'audit', label: 'Privacy Policy & Audit', shortLabel: 'Privacy', icon: ShieldCheck },
    { id: 'settings', label: 'AI Limits & Settings', shortLabel: 'Platform', icon: Settings },
    { id: 'contacts', label: 'Contact Enquiries', shortLabel: 'Enquiries', icon: Mail },
  ];

  return (
    <>
      <AdaptiveDashboardShell
        portalSubtitle="Founder Console"
        brandHeader={
          <button
            type="button"
            onClick={() => onExploreWebsite()}
            title="Explore Public Website (Stay Signed In)"
            className="flex w-full items-center text-left hover:opacity-90"
          >
            <BrandLogo size="sm" subtitle="Founder Console" stacked />
          </button>
        }
        navItems={navItems}
        primaryPhoneTabIds={['overview', 'site_cms', 'scholarships', 'approvals']}
        activeTab={tab}
        onSelectTab={setTab}
        headerTitleIcon={<ShieldCheck className="h-4 w-4 shrink-0 text-blue-600" />}
        headerExtra={<NotificationsBell />}
        sidebarFooter={
          <div>
            <p className="font-semibold text-slate-900 dark:text-slate-100">{user.name}</p>
            <p className="truncate text-slate-500">{user.email}</p>
          </div>
        }
        darkMode={darkMode}
        onToggleDark={onToggleDark}
        onExploreWebsite={() => onExploreWebsite()}
        onLogout={onLogout}
      >
          <DashboardSearchBar
            query={searchQuery}
            onQueryChange={setSearchQuery}
            placeholder="Search platform classrooms, pending login approvals, hiring offers, or institutions..."
            items={[
              ...classrooms.map((cls): DashboardSearchItem => ({
                id: `cls_${cls.id}`,
                category: 'classroom',
                title: cls.title,
                subtitle: `${cls.subject} · Host: ${cls.hostName}`,
                badge: cls.roomCode,
                keywords: `${cls.roomCode} ${cls.subject} ${cls.hostName} classroom`,
                onSelect: () => {
                  setTab('classrooms');
                  onOpenClassroom(cls);
                },
              })),
              ...pendingApprovals.map((req): DashboardSearchItem => ({
                id: `app_${req.id}`,
                category: 'task',
                title: `Login Approval (${req.role}): ${req.applicantName}`,
                subtitle: `${req.trackingId || req.applicantEmail} · Stage: ${req.currentStage}`,
                badge: 'Pending Approval',
                keywords: `approval ${req.role} ${req.trackingId} ${req.requestedInstituteName || ''}`,
                onSelect: () => setTab('approvals'),
              })),
              ...pendingOffers.map((offer): DashboardSearchItem => ({
                id: `ofr_${offer.id}`,
                category: 'task',
                title: `Hiring Offer Approval: ${offer.teacherName}`,
                subtitle: `${offer.instituteName} · ${offer.roleTitle} · ${offer.offerCode}`,
                badge: 'Approve Offer',
                keywords: `hiring offer letter salary ${offer.offerCode} ${offer.instituteName}`,
                onSelect: () => setTab('hiring'),
              })),
              ...institutes
                .filter((i) => i.status === 'pending')
                .map((inst): DashboardSearchItem => ({
                  id: `inst_${inst.id}`,
                  category: 'task',
                  title: `Pending Institution: ${inst.name}`,
                  subtitle: `Admin: ${inst.adminName} (${inst.adminEmail})`,
                  badge: 'Pending Campus',
                  keywords: `institution campus ${inst.name} ${inst.adminEmail}`,
                  onSelect: () => setTab('institutes'),
                })),
            ]}
          />
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}
          {notice && (
            <div className="mb-4 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
              <span>{notice}</span>
              <button type="button" onClick={() => setNotice('')}>
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {tab === 'approvals' && (
            <LoginApprovalsPanel mode="founder" currentUser={user} onApprovedOrUpdated={loadAll} />
          )}

          {tab === 'hiring' && (
            <TeacherHiringPanel mode="founder" />
          )}

          {tab === 'billing_credentials' && (
            <AdminBillingCredentialsStudio mode="founder" />
          )}

          {tab === 'overview' && (
            <div className="space-y-6">
              {/* Quick-Edit Everything Control Center */}
              <div className="rounded-2xl border border-blue-200/80 bg-gradient-to-br from-blue-50/70 via-white to-emerald-50/50 p-5 dark:border-blue-900/50 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      Edit Everything — Live App &amp; Website Control Center
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      Click any card below to edit scholarship rules, pricing, tuition fees &amp; EMI, free classes, homepage text, or FAQs live.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCmsEditor('scholarship_rules')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    Open Full Editor
                  </button>
                </div>

                <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {(
                    [
                      {
                        target: 'scholarship_rules' as FounderCmsSubTab,
                        title: 'Scholarship Eligibility Criteria',
                        desc: 'Edit income cap, min marks %, eligible castes, Nadakacheri URL & waiver tiers',
                        icon: GraduationCap,
                        tone: 'text-emerald-600 dark:text-emerald-400',
                      },
                      {
                        target: 'pricing_plans' as FounderCmsSubTab,
                        title: 'Pricing Plans, Offers & WhatsApp',
                        desc: 'Edit plan prices, discounts, promo banner, WhatsApp numbers & email',
                        icon: Tag,
                        tone: 'text-blue-600 dark:text-blue-400',
                      },
                      {
                        target: 'fees_emi' as FounderCmsSubTab,
                        title: 'Tuition Fees & EMI Calculator',
                        desc: 'Edit subject monthly fees, online/offline add-ons, EMIs & concessions',
                        icon: Calculator,
                        tone: 'text-indigo-600 dark:text-indigo-400',
                      },
                      {
                        target: 'trial_classes' as FounderCmsSubTab,
                        title: 'Free Trial Classes Schedule',
                        desc: 'Add, edit, or delete demo sessions, timings, hosts & seat limits',
                        icon: Calendar,
                        tone: 'text-amber-600 dark:text-amber-400',
                      },
                      {
                        target: 'site_content' as FounderCmsSubTab,
                        title: 'Home Page, Hero & Contact Info',
                        desc: 'Edit announcement bar, headlines, button labels, address & footer',
                        icon: Globe,
                        tone: 'text-sky-600 dark:text-sky-400',
                      },
                      {
                        target: 'faqs' as FounderCmsSubTab,
                        title: 'FAQs & Help Center',
                        desc: 'Add, edit, reorder, or delete public questions & action buttons',
                        icon: HelpCircle,
                        tone: 'text-purple-600 dark:text-purple-400',
                      },
                    ]
                  ).map((card) => {
                    const Icon = card.icon;
                    return (
                      <button
                        key={card.target}
                        type="button"
                        onClick={() => openCmsEditor(card.target)}
                        className="group flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-left transition hover:border-blue-400 hover:shadow-xs dark:border-slate-800 dark:bg-slate-950/70 dark:hover:border-blue-600"
                      >
                        <div className="mt-0.5 rounded-lg bg-slate-100 p-2 dark:bg-slate-800">
                          <Icon className={`h-4 w-4 ${card.tone}`} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 group-hover:text-blue-700 dark:text-white dark:group-hover:text-blue-400">
                            {card.title}
                          </p>
                          <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                            {card.desc}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: 'Registered Institutes', value: counts.institutes || 0, sub: `${counts.pendingInstitutes || 0} pending approval` },
                  { label: 'Teachers & Students', value: (counts.teachers || 0) + (counts.students || 0), sub: `${counts.teachers || 0} teachers · ${counts.students || 0} students` },
                  { label: 'Active Classrooms', value: counts.classrooms || 0, sub: `${counts.recordings || 0} recordings · ${counts.homework || 0} assignments` },
                  { label: 'AI Calls Today', value: counts.aiCallsToday || 0, sub: `${counts.aiCallsTotal || 0} lifetime AI actions` },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                    <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                      {kpi.value}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">{kpi.sub}</p>
                  </div>
                ))}
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="text-sm font-semibold">AI Usage Breakdown</h3>
                  {aiByAction.length === 0 ? (
                    <p className="mt-4 text-xs text-slate-500">No AI requests logged yet.</p>
                  ) : (
                    <div className="mt-4 space-y-2.5">
                      {aiByAction.map((item) => (
                        <div key={item.action} className="flex items-center justify-between text-xs">
                          <span className="font-mono text-slate-600 dark:text-slate-300">
                            {item.action}
                          </span>
                          <span className="font-mono font-semibold tabular-nums">
                            {item.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold">Pending Actions</h3>
                    <button
                      type="button"
                      onClick={() => setTab('forms')}
                      className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      Open Form Builder
                    </button>
                  </div>
                  <div className="mt-4 space-y-3 text-sm">
                    <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3.5 py-2.5 dark:bg-slate-800">
                      <span>Pending Institute Approvals</span>
                      <span className="font-mono font-semibold">{counts.pendingInstitutes || 0}</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3.5 py-2.5 dark:bg-slate-800">
                      <span>Pending Custom Form Submissions</span>
                      <span className="font-mono font-semibold">{counts.pendingSubmissions || 0}</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3.5 py-2.5 dark:bg-slate-800">
                      <span>Public Contact Enquiries</span>
                      <span className="font-mono font-semibold">{contacts.length}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'institutes' && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold">Registered Institutes & Subscription Plans</h2>
              {institutes.length === 0 ? (
                <EmptyStateIllustration
                  variant="approvals"
                  title="No institutions registered yet"
                  description="Schools, colleges, and coaching centers that register with an Institution ID Card will appear here for Founder verification and subscription management."
                />
              ) : (
                <div className="space-y-3">
                  {institutes.map((inst) => (
                    <div
                      key={inst.id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold">{inst.name}</h3>
                          <StatusBadge
                            status={inst.status}
                            accountRole="institute"
                            workflowStage={inst.status === 'approved' ? 'approved' : inst.status === 'rejected' ? 'rejected' : 'founder'}
                            label={
                              inst.status === 'approved'
                                ? 'Approved'
                                : inst.status === 'rejected'
                                ? 'Suspended'
                                : 'Pending'
                            }
                            tooltip={
                              inst.status === 'approved'
                                ? 'Institution is Founder-approved. Its admin and approved teachers can sign in.'
                                : inst.status === 'rejected'
                                ? 'Institution is rejected/suspended. Admin and linked teachers are blocked from signing in.'
                                : 'Institution is pending Founder verification. Linked teachers cannot be activated until approved.'
                            }
                            tooltipAlign="left"
                          />
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Admin: {inst.adminName} ({inst.adminEmail}) · {inst.teacherCount || 0} teachers ·{' '}
                          {inst.studentCount || 0} students · {inst.classroomCount || 0} classes
                        </p>
                        {(inst.isSuspended || inst.status === 'suspended') && (
                          <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                            Suspended:{' '}
                            {inst.suspensionReason ||
                              'Suspended by Founder due to conduct or compliance policy violation.'}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={inst.plan}
                          onChange={(e) => updateInstitute(inst.id, { plan: e.target.value })}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                        >
                          <option value="free">Free Plan</option>
                          <option value="academy">Academy Plan</option>
                          <option value="enterprise">Enterprise Plan</option>
                        </select>
                        <input
                          type="number"
                          defaultValue={inst.aiDailyLimit}
                          onBlur={(e) =>
                            updateInstitute(inst.id, { aiDailyLimit: Number(e.target.value) })
                          }
                          title="Daily AI Quota"
                          className="w-24 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                        {(inst.status !== 'approved' || inst.isSuspended) && (
                          <button
                            type="button"
                            onClick={() => updateInstitute(inst.id, { status: 'approved' })}
                            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                          >
                            {inst.isSuspended ? 'Restore' : 'Approve'}
                          </button>
                        )}
                        {!inst.isSuspended && inst.status === 'approved' && (
                          <button
                            type="button"
                            onClick={() =>
                              updateInstitute(inst.id, {
                                status: 'suspended',
                                suspensionReason:
                                  'Institution suspended by Founder for abnormal conduct or student treatment policy violation.',
                              })
                            }
                            className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                          >
                            Suspend
                          </button>
                        )}
                        {inst.status !== 'rejected' && (
                          <button
                            type="button"
                            onClick={() => updateInstitute(inst.id, { status: 'rejected' })}
                            className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400"
                          >
                            Reject
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'conduct' && <ConductGovernancePanel mode="founder" />}

          {tab === 'forms' && <FormBuilder />}

          {tab === 'users' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                  <tr>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Institute</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium">{u.name}</p>
                        <p className="text-xs text-slate-500">{u.email}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                        {u.instituteName || '—'}
                      </td>
                      <td className="px-4 py-3">
                        {u.role === 'founder' ? (
                          <span className="font-semibold text-blue-700 dark:text-blue-400">
                            Founder
                          </span>
                        ) : (
                          <select
                            value={u.role}
                            onChange={(e) => updateUser(u.id, { role: e.target.value })}
                            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                          >
                            <option value="institute">Institute</option>
                            <option value="teacher">Teacher</option>
                            <option value="student">Student</option>
                          </select>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {u.role === 'founder' ? (
                          <StatusBadge
                            status="approved"
                            accountRole="founder"
                            tooltip="Founder root administrator account with full platform governance permissions."
                            responsibleParty="None (Platform Root Admin)"
                            nextAction="Oversees institution, teacher, student, and hiring offer approvals."
                            tooltipAlign="right"
                          />
                        ) : (
                          <div className="flex items-center gap-2">
                            <StatusBadge
                              status={u.status}
                              accountRole={u.role}
                              tooltipAlign="right"
                            />
                            <select
                              value={u.status}
                              onChange={(e) => updateUser(u.id, { status: e.target.value })}
                              aria-label={`Change verification status for ${u.name}`}
                              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                            >
                              <option value="active">Approved</option>
                              <option value="pending">Pending</option>
                              <option value="suspended">Suspended</option>
                            </select>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'classrooms' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold">Platform Classrooms ({classrooms.length})</h2>
                {classrooms.length === 0 ? (
                  <div className="mt-3">
                    <EmptyStateIllustration
                      variant="classrooms"
                      title="No active classrooms across the platform"
                      description="Live and scheduled classrooms created by approved teachers and institutions will appear here for platform-wide monitoring."
                    />
                  </div>
                ) : (() => {
                  const filteredClassrooms = classrooms.filter((cls) =>
                    matchesSearchQuery(searchQuery, cls.title, cls.subject, cls.roomCode, cls.hostName)
                  );
                  if (filteredClassrooms.length === 0) {
                    return (
                      <div className="mt-3">
                        <EmptyStateIllustration
                          variant="search"
                          compact
                          title={`No classrooms match "${searchQuery.trim()}"`}
                          description="Try another classroom title, subject, room code, or host teacher name."
                          actionLabel="Clear Search Filter"
                          onAction={() => setSearchQuery('')}
                        />
                      </div>
                    );
                  }
                  return (
                    <div className="mt-3 grid gap-4 md:grid-cols-2">
                      {filteredClassrooms.map((cls) => (
                        <div
                          key={cls.id}
                          className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                        >
                          <div>
                            <p className="font-mono text-xs text-slate-500">
                              {cls.roomCode} · {cls.subject}
                            </p>
                            <h3 className="font-semibold">{cls.title}</h3>
                            <p className="text-xs text-slate-500">
                              Host: {cls.hostName} · {cls.activeCount || 0} live
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenClassroom(cls)}
                            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-blue-600"
                          >
                            Monitor Board
                          </button>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>

              <div>
                <h2 className="text-lg font-semibold">Session Recordings ({recordings.length})</h2>
                <div className="mt-3 grid gap-4 md:grid-cols-3">
                  {recordings.map((rec) => (
                    <div
                      key={rec.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <Film className="h-3.5 w-3.5" />
                        <span>{rec.classTitle}</span>
                      </div>
                      <h4 className="mt-1 font-semibold text-sm">{rec.title}</h4>
                      <p className="mt-1 text-xs text-slate-500">
                        By {rec.recordedByName} · {Math.round(rec.durationSeconds / 60)}m
                      </p>
                      <div className="mt-3 flex gap-2">
                        {rec.playbackUrl && (
                          <button
                            type="button"
                            onClick={() => setActiveVideo(rec)}
                            className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-xs text-white dark:bg-blue-600"
                          >
                            <Play className="h-3 w-3" /> Play
                          </button>
                        )}
                        {rec.webViewLink && (
                          <a
                            href={rec.webViewLink}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs dark:border-slate-700"
                          >
                            <ExternalLink className="h-3 w-3" /> Drive
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'settings' && (
            <form
              onSubmit={saveSettings}
              className="max-w-xl space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
            >
              <h2 className="text-base font-semibold">Platform Settings & AI API Quotas</h2>
              {[
                { key: 'platformName', label: 'Platform Name' },
                { key: 'dailyAiLimitFree', label: 'Daily AI Limit (Free Tier)' },
                { key: 'dailyAiLimitAcademy', label: 'Daily AI Limit (Academy Tier)' },
                { key: 'dailyAiLimitEnterprise', label: 'Daily AI Limit (Enterprise Tier)' },
              ].map((field) => (
                <div key={field.key}>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {field.label}
                  </label>
                  <input
                    type="text"
                    value={settings[field.key] || ''}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              ))}
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-blue-600"
              >
                Save Platform Settings
              </button>
            </form>
          )}

          {tab === 'contacts' && (
            <div className="space-y-3">
              <h2 className="text-lg font-semibold">Public Contact Enquiries ({contacts.length})</h2>
              {contacts.length === 0 ? (
                <EmptyStateIllustration
                  variant="records"
                  compact
                  title="No enquiries received yet"
                  description="Messages submitted by prospective institutions, teachers, or parents through the public contact form will appear here."
                />
              ) : (
                contacts.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {c.name} ({c.email}) {c.organization ? `· ${c.organization}` : ''}
                      </span>
                      <span>{new Date(Number(c.created_at)).toLocaleString()}</span>
                    </div>
                    <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">{c.message}</p>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'pricing' && (
            <form onSubmit={handleSavePricing} className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    Editable Pricing Plans &amp; Special Offers
                  </h2>
                  <p className="text-xs text-slate-500">
                    Edit prices, launch promotional offers, add strikethrough original prices, and publish live to the website.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onExploreWebsite('pricing')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Globe className="h-3.5 w-3.5 text-blue-600" />
                    Preview Live Pricing
                  </button>
                  <button
                    type="button"
                    onClick={handleAddPlan}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Plan
                  </button>
                  <button
                    type="submit"
                    disabled={savingPricing}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingPricing ? 'Saving...' : 'Save & Publish Pricing'}
                  </button>
                </div>
              </div>

              {/* Direct WhatsApp & Email Plan Contact Settings (No Payment Gateways) */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 dark:border-emerald-900/60 dark:bg-emerald-950/20">
                <div className="flex items-center gap-2">
                  <MessageCircle className="h-4 w-4 text-emerald-600" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Direct WhatsApp &amp; Email Plan Activation (Zero Payment Gateways)
                  </h3>
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Clicking any paid plan routes directly to your WhatsApp numbers or Email. Settle payment personally and activate the institute’s plan right here from Founder Admin. Free plans activate instantly.
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Primary WhatsApp Number
                    </label>
                    <input
                      type="tel"
                      value={pricing.whatsappPrimary || ''}
                      onChange={(e) =>
                        setPricing((prev) => ({ ...prev, whatsappPrimary: e.target.value }))
                      }
                      placeholder="9036698144"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Alternate WhatsApp Number
                    </label>
                    <input
                      type="tel"
                      value={pricing.whatsappSecondary || ''}
                      onChange={(e) =>
                        setPricing((prev) => ({ ...prev, whatsappSecondary: e.target.value }))
                      }
                      placeholder="9916798144"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Plan Inquiry Email
                    </label>
                    <input
                      type="email"
                      value={pricing.inquiryEmail || ''}
                      onChange={(e) =>
                        setPricing((prev) => ({ ...prev, inquiryEmail: e.target.value }))
                      }
                      placeholder="mohammedshoaib1196@gmail.com"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                </div>
              </div>

              {/* Global Offer Banner Settings */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Tag className="h-4 w-4 text-emerald-600" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Promotional Offer Banner
                    </h3>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={pricing.offerBannerEnabled}
                      onChange={(e) =>
                        setPricing((prev) => ({ ...prev, offerBannerEnabled: e.target.checked }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-blue-600"
                    />
                    Show Offer Banner on Pricing Page
                  </label>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Offer Banner Headline
                    </label>
                    <input
                      type="text"
                      value={pricing.offerBannerText}
                      onChange={(e) =>
                        setPricing((prev) => ({ ...prev, offerBannerText: e.target.value }))
                      }
                      placeholder="e.g. Back-to-School Special: 40% OFF all Institute Plans!"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Promo / Offer Code (Optional)
                    </label>
                    <input
                      type="text"
                      value={pricing.offerCode}
                      onChange={(e) =>
                        setPricing((prev) => ({ ...prev, offerCode: e.target.value }))
                      }
                      placeholder="e.g. DESK40"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Offer Validity / Note (Optional)
                    </label>
                    <input
                      type="text"
                      value={pricing.offerExpiry}
                      onChange={(e) =>
                        setPricing((prev) => ({ ...prev, offerExpiry: e.target.value }))
                      }
                      placeholder="e.g. Valid until 31 Dec · First 50 Institutes"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                </div>
              </div>

              {/* Editable Pricing Cards */}
              <div className="grid gap-5 lg:grid-cols-2">
                {pricing.plans.map((plan, idx) => (
                  <div
                    key={plan.id || idx}
                    className={`rounded-xl border bg-white p-5 dark:bg-slate-900 ${
                      plan.highlighted
                        ? 'border-blue-400 ring-1 ring-blue-500/20 dark:border-blue-600'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                      <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">
                        Plan #{idx + 1}
                      </span>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={isPlanFree(plan)}
                            onChange={(e) => updatePlanField(idx, 'isFree', e.target.checked)}
                            className="rounded border-slate-300 text-indigo-600"
                          />
                          Free Plan
                        </label>
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={Boolean(plan.offerActive)}
                            onChange={(e) => updatePlanField(idx, 'offerActive', e.target.checked)}
                            className="rounded border-slate-300 text-emerald-600"
                          />
                          Offer Active
                        </label>
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={Boolean(plan.highlighted)}
                            onChange={(e) => updatePlanField(idx, 'highlighted', e.target.checked)}
                            className="rounded border-slate-300 text-blue-600"
                          />
                          Popular
                        </label>
                        {pricing.plans.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemovePlan(idx)}
                            className="rounded p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            title="Delete Plan"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                          Plan Name
                        </label>
                        <input
                          type="text"
                          required
                          value={plan.name}
                          onChange={(e) => updatePlanField(idx, 'name', e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                          Subtitle / Audience
                        </label>
                        <input
                          type="text"
                          value={plan.note}
                          onChange={(e) => updatePlanField(idx, 'note', e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                          Current / Offer Price
                        </label>
                        <input
                          type="text"
                          required
                          value={plan.price}
                          onChange={(e) => updatePlanField(idx, 'price', e.target.value)}
                          placeholder="e.g. $29 / mo or ₹999 / mo"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm font-semibold dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                          Original Price (Strikethrough when Offer Active)
                        </label>
                        <input
                          type="text"
                          value={plan.originalPrice}
                          onChange={(e) => updatePlanField(idx, 'originalPrice', e.target.value)}
                          placeholder="e.g. $49 / mo"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                          Offer Label (e.g. 40% OFF · Festive Deal)
                        </label>
                        <input
                          type="text"
                          value={plan.offerBadge}
                          onChange={(e) => updatePlanField(idx, 'offerBadge', e.target.value)}
                          placeholder="e.g. 40% OFF"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                            Button Text
                          </label>
                          <input
                            type="text"
                            value={plan.cta}
                            onChange={(e) => updatePlanField(idx, 'cta', e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                            Opens Portal
                          </label>
                          <select
                            value={plan.role}
                            onChange={(e) => updatePlanField(idx, 'role', e.target.value as UserRole)}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                          >
                            <option value="teacher">Teacher</option>
                            <option value="institute">Institute</option>
                            <option value="student">Student</option>
                          </select>
                        </div>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                          Included Features (one per line)
                        </label>
                        <textarea
                          rows={4}
                          value={plan.features.join('\n')}
                          onChange={(e) =>
                            updatePlanField(
                              idx,
                              'features',
                              e.target.value.split('\n')
                            )
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs leading-relaxed dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Incoming Plan Requests (WhatsApp / Email Inquiries) */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Incoming Plan Requests ({planInquiries.length})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Talk on WhatsApp or Email, confirm personal payment, then assign &amp; activate the institution’s plan directly below.
                    </p>
                  </div>
                </div>

                {planInquiries.length === 0 ? (
                  <p className="mt-4 rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-700">
                    No plan requests yet. When an institute submits a plan request from the Pricing page or Institute Settings, it will appear here for one-click activation.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {planInquiries.map((inq) => {
                      const selectedInstId =
                        inquiryInstMap[inq.id] !== undefined
                          ? inquiryInstMap[inq.id]
                          : inq.instituteId || '';
                      const defaultPlanTier = inq.planName.toLowerCase().includes('enterprise')
                        ? 'enterprise'
                        : inq.planName.toLowerCase().includes('free')
                        ? 'free'
                        : 'academy';
                      const selectedPlanTier = inquiryPlanMap[inq.id] || defaultPlanTier;
                      return (
                        <div
                          key={inq.id}
                          className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-800/40"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-bold text-slate-900 dark:text-white">
                                  {inq.name}
                                  {inq.instituteName && inq.instituteName !== inq.name
                                    ? ` · ${inq.instituteName}`
                                    : ''}
                                </span>
                                <span className="rounded bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-800 dark:bg-blue-950/60 dark:text-blue-200">
                                  {inq.planName} ({inq.planPrice || 'Custom'})
                                </span>
                                <span
                                  className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                                    inq.status === 'activated'
                                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                      : inq.status === 'contacted'
                                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                      : inq.status === 'closed'
                                      ? 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300'
                                      : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                  }`}
                                >
                                  {inq.status}
                                  {inq.assignedPlan ? ` · ${inq.assignedPlan}` : ''}
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                                {inq.phone ? `Phone/WA: ${inq.phone}` : ''}
                                {inq.phone && inq.email ? ' · ' : ''}
                                {inq.email ? `Email: ${inq.email}` : ''}
                                {' · '}
                                {new Date(inq.createdAt).toLocaleString()}
                              </p>
                              {inq.message && (
                                <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-200">
                                  “{inq.message}”
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {inq.phone && (
                                <a
                                  href={buildWhatsAppUrl(
                                    inq.phone,
                                    `Assalamu Alaikum / Hello ${inq.name}, regarding your EDU by DeenJourney ${inq.planName} request — let's discuss and activate your plan!`
                                  )}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                                >
                                  <MessageCircle className="h-3.5 w-3.5" />
                                  Reply WhatsApp
                                </a>
                              )}
                              {inq.email && (
                                <a
                                  href={buildEmailUrl(
                                    inq.email,
                                    `Re: EDU by DeenJourney ${inq.planName} Plan Request`,
                                    `Hello ${inq.name},\n\nThank you for requesting the ${inq.planName} plan on EDU by DeenJourney. Let's finalize the details and activate your plan.`
                                  )}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                                >
                                  <Mail className="h-3.5 w-3.5" />
                                  Reply Email
                                </a>
                              )}
                            </div>
                          </div>

                          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
                            <select
                              value={selectedInstId}
                              onChange={(e) =>
                                setInquiryInstMap((prev) => ({ ...prev, [inq.id]: e.target.value }))
                              }
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-600 dark:bg-slate-800"
                            >
                              <option value="">Select Registered Institute...</option>
                              {institutes.map((inst) => (
                                <option key={inst.id} value={inst.id}>
                                  {inst.name} ({inst.plan})
                                </option>
                              ))}
                            </select>
                            <select
                              value={selectedPlanTier}
                              onChange={(e) =>
                                setInquiryPlanMap((prev) => ({ ...prev, [inq.id]: e.target.value }))
                              }
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-600 dark:bg-slate-800"
                            >
                              <option value="free">Free Plan</option>
                              <option value="academy">Academy Plan</option>
                              <option value="enterprise">Enterprise Plan</option>
                            </select>
                            <button
                              type="button"
                              disabled={!selectedInstId}
                              onClick={() =>
                                handleUpdatePlanInquiry(inq.id, {
                                  assignInstituteId: selectedInstId,
                                  assignPlan: selectedPlanTier,
                                  status: 'activated',
                                })
                              }
                              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                            >
                              Activate Plan for Institute
                            </button>
                            {inq.status === 'pending' && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdatePlanInquiry(inq.id, { status: 'contacted' })
                                }
                                className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                              >
                                Mark Contacted
                              </button>
                            )}
                            {inq.status !== 'closed' && (
                              <button
                                type="button"
                                onClick={() => handleUpdatePlanInquiry(inq.id, { status: 'closed' })}
                                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                              >
                                Close
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </form>
          )}

          {tab === 'scholarships' && (
            <FounderScholarshipsPanel
              students={users.filter((u) => u.role === 'student')}
              onCountChange={setPendingScholarshipsCount}
              onEditCriteria={() => openCmsEditor('scholarship_rules')}
            />
          )}

          {tab === 'site_cms' && (
            <FounderSiteCmsPanel
              initialSubTab={cmsSubTab}
              onPricingSaved={(next) => setPricing(next)}
            />
          )}

          {tab === 'fees' && <FeeManagementPanel role="founder" />}

          {tab === 'report_cards' && <ReportCardsCertificatesPanel role="founder" />}

          {tab === 'audit' && (
            <div className="space-y-8">
              <PrivacyPolicyContent />
              <PrivacyAuditPanel user={user} />
            </div>
          )}
      </AdaptiveDashboardShell>

      {activeVideo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="w-full max-w-3xl overflow-hidden rounded-2xl bg-slate-900 p-4 text-white">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold">{activeVideo.title}</h3>
              <button type="button" onClick={() => setActiveVideo(null)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <video src={activeVideo.playbackUrl} controls autoPlay className="w-full rounded-lg" />
          </div>
        </div>
      )}
    </>
  );
};
