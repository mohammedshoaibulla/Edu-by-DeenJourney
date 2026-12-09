import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  Building2,
  Calculator,
  Calendar,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  CreditCard,
  ExternalLink,
  FileText,
  Film,
  FlaskConical,
  GraduationCap,
  Home,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Menu,
  Monitor,
  Moon,
  PenTool,
  Presentation,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Tablet,
  Tag,
  User,
  Users,
  Video,
  X,
} from 'lucide-react';
import { AdvancedWhiteboard } from './AdvancedWhiteboard';
import { PptExplainerStudio } from './edu/PptExplainerStudio';
import { VirtualScienceLab } from './edu/VirtualScienceLab';
import { ApprovalTrackerSection } from './edu/ApprovalTrackerSection';
import { PrivacyPolicyContent } from './edu/PrivacyPolicyView';
import { DeviceModeQuickSwitcher } from './edu/AppSettingsModal';
import { BrandLogo, BRAND_NAME } from './BrandLogo';
import { apiFetch } from '../lib/api';
import { useDeviceLayout, type DeviceModeSetting } from '../lib/deviceLayout';
import { useEscapeKey } from '../lib/keyboardShortcuts';
import { getAccessToken, googleSignIn } from '../lib/firebase';
import { createGoogleMeetSpace } from '../lib/googleWorkspace';
import type { AuthUser, Classroom, CustomForm, PricingConfig, UserRole } from '../types';

interface PublicSiteProps {
  darkMode: boolean;
  onToggleDark: () => void;
  onOpenPortal: (role: UserRole) => void;
  onOpenPublicForm: (slug: string) => void;
  currentUser?: AuthUser | null;
  initialView?: string;
  onReturnToDashboard?: () => void;
  onLogout?: () => void;
}

type PublicView =
  | 'home'
  | 'track_approval'
  | 'online_class'
  | 'whiteboard'
  | 'explain_ppt'
  | 'science_lab'
  | 'features'
  | 'pricing'
  | 'privacy'
  | 'founder'
  | 'contact';

interface PlatformStats {
  institutes: number;
  approvedInstitutes: number;
  teachers: number;
  students: number;
  classrooms: number;
  recordings: number;
  homework: number;
  aiCalls: number;
  publishedForms: number;
  liveUsersOnline: number;
}

const VALID_PUBLIC_VIEWS = new Set<PublicView>([
  'home',
  'track_approval',
  'online_class',
  'whiteboard',
  'explain_ppt',
  'science_lab',
  'features',
  'pricing',
  'privacy',
  'founder',
  'contact',
]);

export const PublicSite: React.FC<PublicSiteProps> = ({
  darkMode,
  onToggleDark,
  onOpenPortal,
  onOpenPublicForm,
  currentUser,
  initialView,
  onReturnToDashboard,
  onLogout,
}) => {
  const [activeView, setActiveView] = useState<PublicView>(() =>
    initialView && VALID_PUBLIC_VIEWS.has(initialView as PublicView)
      ? (initialView as PublicView)
      : 'home'
  );
  const [menuOpen, setMenuOpen] = useState(false);

  const [pricingConfig, setPricingConfig] = useState<PricingConfig>({
    offerBannerEnabled: false,
    offerBannerText: '',
    offerCode: '',
    offerExpiry: '',
    plans: [
      {
        id: 'educator-free',
        name: 'Educator Free',
        note: 'For individual teachers',
        price: '$0',
        originalPrice: '',
        offerBadge: '',
        offerActive: false,
        highlighted: false,
        features: [
          'Full Smart Whiteboard, Explain PPT & Math Tools',
          '40 daily AI Solver & Assistant calls',
          'Google Meet & Drive recording archive',
          'Homework, attendance & parent reports',
        ],
        cta: 'Open Teacher Portal',
        role: 'teacher',
      },
      {
        id: 'coaching-academy',
        name: 'Coaching Academy',
        note: 'For schools & coaching centers',
        price: '$49 / mo',
        originalPrice: '$79 / mo',
        offerBadge: '38% OFF',
        offerActive: false,
        highlighted: true,
        features: [
          'Dedicated Institute Admin Portal',
          'Up to 30 teachers & unlimited classes',
          '250 daily AI calls across faculty',
          'Monthly attendance & Excel/PDF export',
        ],
        cta: 'Register Institute',
        role: 'institute',
      },
      {
        id: 'institute-enterprise',
        name: 'Institute Enterprise',
        note: 'For multi-branch campuses',
        price: 'Custom',
        originalPrice: '',
        offerBadge: '',
        offerActive: false,
        highlighted: false,
        features: [
          'Multi-campus administration',
          'Custom daily AI quotas',
          'Custom admission & hiring form flows',
          'Direct onboarding support',
        ],
        cta: 'Register Institute',
        role: 'institute',
      },
    ],
  });

  const [stats, setStats] = useState<PlatformStats>({
    institutes: 0,
    approvedInstitutes: 0,
    teachers: 0,
    students: 0,
    classrooms: 0,
    recordings: 0,
    homework: 0,
    aiCalls: 0,
    publishedForms: 0,
    liveUsersOnline: 0,
  });
  const [recentInstitutes, setRecentInstitutes] = useState<
    { id: string; name: string; plan: string; createdAt: number }[]
  >([]);
  const [registeredTeachers, setRegisteredTeachers] = useState<
    { id: string; name: string; instituteName: string; isIndependent?: boolean; createdAt: number }[]
  >([]);
  const [registeredStudents, setRegisteredStudents] = useState<
    { studentId: string; createdAt: number }[]
  >([]);
  const [homeDirectoryTab, setHomeDirectoryTab] = useState<
    'institutes' | 'teachers' | 'students' | 'hire'
  >('institutes');
  const [statsLoading, setStatsLoading] = useState(true);

  // Instant Google Meet & Online Class Hub state
  const [instantMeetUri, setInstantMeetUri] = useState('');
  const [creatingMeet, setCreatingMeet] = useState(false);
  const [meetError, setMeetError] = useState('');
  const [copiedMeet, setCopiedMeet] = useState(false);
  const [liveClassrooms, setLiveClassrooms] = useState<Classroom[]>([]);

  // Published forms
  const [publicForms, setPublicForms] = useState<CustomForm[]>([]);

  // Contact form
  const [cName, setCName] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cOrg, setCOrg] = useState('');
  const [cMsg, setCMsg] = useState('');
  const [cSending, setCSending] = useState(false);
  const [cSent, setCSent] = useState(false);
  const [cErr, setCErr] = useState('');

  const loadPricing = () => {
    apiFetch<{ pricing: PricingConfig }>('/api/public/pricing')
      .then((res) => {
        if (res?.pricing?.plans?.length) setPricingConfig(res.pricing);
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (initialView && VALID_PUBLIC_VIEWS.has(initialView as PublicView)) {
      setActiveView(initialView as PublicView);
    }
  }, [initialView]);

  const loadPublicDashboard = () => {
    setStatsLoading(true);
    Promise.all([
      apiFetch<{
        stats: PlatformStats;
        recentInstitutes: any[];
        registeredTeachers?: any[];
        registeredStudents?: any[];
      }>('/api/public/stats'),
      apiFetch<{ forms: CustomForm[] }>('/api/public/forms'),
      apiFetch<{ classrooms: Classroom[] }>('/api/classrooms').catch(() => ({ classrooms: [] })),
      apiFetch<{ pricing: PricingConfig }>('/api/public/pricing').catch(() => ({ pricing: null })),
    ])
      .then(([statRes, formRes, clsRes, prcRes]) => {
        if (statRes.stats) setStats(statRes.stats);
        setRecentInstitutes(statRes.recentInstitutes || []);
        setRegisteredTeachers(statRes.registeredTeachers || []);
        setRegisteredStudents(statRes.registeredStudents || []);
        setPublicForms(formRes.forms || []);
        setLiveClassrooms(clsRes.classrooms || []);
        if (prcRes?.pricing?.plans?.length) setPricingConfig(prcRes.pricing);
      })
      .catch(() => {})
      .finally(() => setStatsLoading(false));
  };

  useEffect(() => {
    loadPublicDashboard();
  }, []);

  useEffect(() => {
    if (activeView === 'home') loadPublicDashboard();
    if (activeView === 'pricing') loadPricing();
  }, [activeView]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const switchView = (view: PublicView) => {
    setActiveView(view);
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartInstantMeet = async () => {
    setCreatingMeet(true);
    setMeetError('');
    try {
      let token = getAccessToken();
      if (!token) {
        const res = await googleSignIn();
        token = res.accessToken;
      }
      const space = await createGoogleMeetSpace(token);
      setInstantMeetUri(space.meetingUri);
    } catch (err: any) {
      setMeetError(
        err?.message || 'Unable to create Google Meet link. Please allow Google sign-in and try again.'
      );
    } finally {
      setCreatingMeet(false);
    }
  };

  const handleCopyMeetLink = (url: string) => {
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedMeet(true);
    setTimeout(() => setCopiedMeet(false), 2000);
  };



  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCSending(true);
    setCErr('');
    try {
      await apiFetch('/api/public/contact', {
        method: 'POST',
        body: JSON.stringify({
          name: cName.trim(),
          email: cEmail.trim(),
          organization: cOrg.trim(),
          message: cMsg.trim(),
        }),
      });
      setCSent(true);
      setCName('');
      setCEmail('');
      setCOrg('');
      setCMsg('');
    } catch (err: any) {
      setCErr(err?.message || 'Could not send message.');
    } finally {
      setCSending(false);
    }
  };

  const navItems: { id: PublicView; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'home', label: 'Home Dashboard', icon: Home },
    { id: 'track_approval', label: 'Track Approval Status', icon: Search },
    { id: 'online_class', label: 'Online Classes (Google Meet)', icon: Video },
    { id: 'whiteboard', label: 'Advanced Whiteboard', icon: PenTool },
    { id: 'explain_ppt', label: 'Explain PPT & PDF', icon: Presentation },
    { id: 'science_lab', label: 'Virtual Science Lab', icon: FlaskConical },
    { id: 'features', label: 'Platform Features', icon: Sparkles },
    { id: 'pricing', label: 'Pricing Plans', icon: CreditCard },
    { id: 'privacy', label: 'Privacy Policy & Rules', icon: ShieldCheck },
    { id: 'founder', label: 'About Developer & Founder', icon: User },
    { id: 'contact', label: 'Contact', icon: Mail },
  ];

  const renderLoginApprovalGate = (featureTitle: string) => {
    const isFeeAdminBlocked = currentUser?.role === 'fee_admin';
    return (
      <main className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-bold text-slate-900 dark:text-white">
            {isFeeAdminBlocked
              ? 'Fee Collector Access Restricted'
              : `Login & Admin Approval Required for ${featureTitle}`}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {isFeeAdminBlocked
              ? 'Your account is an Institute Fee Admin with access strictly limited to student fee collection and receipts.'
              : 'On EDU by DeenJourney, no Institution, Teacher, or Student can access online classrooms, whiteboards, or labs without an approved login verified by Institution Admin and Founder.'}
          </p>

          {isFeeAdminBlocked ? (
            <div className="mt-6 flex flex-wrap justify-center gap-2.5">
              {onReturnToDashboard && (
                <button
                  type="button"
                  onClick={onReturnToDashboard}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600"
                >
                  <LayoutDashboard className="h-4 w-4" />
                  Return to Fee Collector Dashboard
                </button>
              )}
            </div>
          ) : (
            <div className="mt-6 space-y-3">
              <div className="grid gap-2.5 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => onOpenPortal('institute')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-800 hover:border-blue-400 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <Building2 className="h-4 w-4 text-blue-600" />
                  Institute Login
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPortal('teacher')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-800 hover:border-blue-400 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <Users className="h-4 w-4 text-emerald-600" />
                  Teacher Login
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPortal('student')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-800 hover:border-blue-400 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <GraduationCap className="h-4 w-4 text-indigo-600" />
                  Student Login
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2 text-xs">
                <button
                  type="button"
                  onClick={() => switchView('track_approval')}
                  className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
                >
                  Track Pending Approval Status
                </button>
                <span className="text-slate-300 dark:text-slate-700">•</span>
                <button
                  type="button"
                  onClick={() => switchView('privacy')}
                  className="font-semibold text-slate-600 hover:underline dark:text-slate-300"
                >
                  Read Privacy Policy &amp; Governance Rules
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    );
  };

  const {
    selectedMode,
    effectiveMode,
    isSimulatedFrame,
    setSelectedMode,
    setSettingsOpen,
  } = useDeviceLayout();
  const isPhoneView = effectiveMode === 'phone';
  const isTabletView = effectiveMode === 'tablet';

  useEscapeKey(menuOpen, () => setMenuOpen(false));

  return (
    <div
      className={`min-h-screen text-slate-900 dark:text-slate-100 ${
        isSimulatedFrame
          ? 'bg-slate-200/80 dark:bg-slate-950'
          : 'bg-slate-50 dark:bg-slate-950'
      }`}
    >
      {isSimulatedFrame && (
        <div className="sticky top-0 z-50 flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-100/95 px-4 py-2 text-xs text-slate-600 backdrop-blur-sm no-print dark:border-slate-800 dark:bg-slate-900/95 dark:text-slate-300">
          <div className="flex items-center gap-2">
            {isPhoneView ? (
              <Smartphone className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            ) : (
              <Tablet className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            )}
            <span className="font-medium capitalize">{effectiveMode} View Active</span>
          </div>
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'phone', label: 'Phone', icon: Smartphone },
                { id: 'tablet', label: 'Tablet', icon: Tablet },
                { id: 'desktop', label: 'Desktop', icon: Monitor },
              ] as { id: DeviceModeSetting; label: string; icon: React.FC<{ className?: string }> }[]
            ).map((m) => {
              const Icon = m.icon;
              const active = selectedMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMode(m.id)}
                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-blue-600'
                      : 'text-slate-600 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  {m.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setSelectedMode('auto')}
              className="ml-1 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Auto
            </button>
          </div>
        </div>
      )}

      <div
        data-adaptive-content="true"
        className={`min-h-screen bg-slate-50 dark:bg-slate-950 ${
          isSimulatedFrame
            ? isPhoneView
              ? 'mx-auto w-full max-w-[430px] border-x border-slate-200 shadow-2xl dark:border-slate-800'
              : isTabletView
                ? 'mx-auto w-full max-w-[920px] border-x border-slate-200 shadow-2xl dark:border-slate-800'
                : 'w-full'
            : 'w-full'
        }`}
      >
      {/* Top Bar with 3-Line Menu Beside Brand + Responsive Online Class, Whiteboard & Device Controls */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:h-16 sm:px-6">
          <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open navigation menu"
              title="Open menu"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => switchView('home')}
              className="flex shrink-0 items-center text-left"
              aria-label={`${BRAND_NAME} Home`}
            >
              <BrandLogo size="sm" />
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {!isPhoneView && (
              <>
                <button
                  type="button"
                  onClick={() => switchView('online_class')}
                  className={`hidden whitespace-nowrap sm:inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                    activeView === 'online_class'
                      ? 'bg-emerald-700 text-white shadow-sm'
                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                  }`}
                >
                  <Video className="h-3.5 w-3.5 shrink-0" />
                  <span>Online Class</span>
                  {!isTabletView && <span className="hidden lg:inline">(Google Meet)</span>}
                </button>

                <button
                  type="button"
                  onClick={() => switchView('whiteboard')}
                  className={`hidden whitespace-nowrap sm:inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                    activeView === 'whiteboard'
                      ? 'bg-blue-700 text-white shadow-sm'
                      : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700'
                  }`}
                >
                  <PenTool className="h-3.5 w-3.5 shrink-0" />
                  <span>Whiteboard</span>
                </button>

                <button
                  type="button"
                  onClick={() => switchView('explain_ppt')}
                  className={`hidden whitespace-nowrap md:inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                    activeView === 'explain_ppt'
                      ? 'bg-indigo-700 text-white shadow-sm'
                      : 'bg-indigo-600 text-white hover:bg-indigo-700'
                  }`}
                >
                  <Presentation className="h-3.5 w-3.5 shrink-0" />
                  <span>PPT / PDF</span>
                </button>
              </>
            )}

            {currentUser && onReturnToDashboard && (
              <button
                type="button"
                onClick={onReturnToDashboard}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
                title={`Return to ${currentUser.role === 'founder' ? 'Founder Admin' : 'Dashboard'}`}
              >
                <LayoutDashboard className="h-3.5 w-3.5 shrink-0" />
                <span>{currentUser.role === 'founder' ? 'Admin' : 'Dashboard'}</span>
              </button>
            )}

            <DeviceModeQuickSwitcher compact={isPhoneView} />

            <button
              type="button"
              onClick={onToggleDark}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Dedicated Clean Mobile Quick-Action Bar (Always shown in Phone View) */}
        <div
          className={`keep-grid-cols grid-cols-3 gap-1.5 border-t border-slate-100 px-3 py-2 dark:border-slate-800 ${
            isPhoneView ? 'grid' : 'grid sm:hidden'
          }`}
        >
          <button
            type="button"
            onClick={() => switchView('online_class')}
            className={`inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2 py-2 text-[11px] font-semibold transition ${
              activeView === 'online_class'
                ? 'bg-emerald-700 text-white shadow-sm'
                : 'bg-emerald-600 text-white hover:bg-emerald-700'
            }`}
          >
            <Video className="h-3.5 w-3.5 shrink-0" />
            <span>Online Class</span>
          </button>

          <button
            type="button"
            onClick={() => switchView('whiteboard')}
            className={`inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2 py-2 text-[11px] font-semibold transition ${
              activeView === 'whiteboard'
                ? 'bg-blue-700 text-white shadow-sm'
                : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700'
            }`}
          >
            <PenTool className="h-3.5 w-3.5 shrink-0" />
            <span>Whiteboard</span>
          </button>

          <button
            type="button"
            onClick={() => switchView('explain_ppt')}
            className={`inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2 py-2 text-[11px] font-semibold transition ${
              activeView === 'explain_ppt'
                ? 'bg-indigo-700 text-white shadow-sm'
                : 'bg-indigo-600 text-white hover:bg-indigo-700'
            }`}
          >
            <Presentation className="h-3.5 w-3.5 shrink-0" />
            <span>PPT / PDF</span>
          </button>
        </div>
      </header>

      {/* Slide-Out 3-Line Side Menu Drawer (Contains All Pages, Login Portals & Forms) */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]"
            onClick={() => setMenuOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-76 max-w-[85vw] flex-col border-r border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
              <BrandLogo size="sm" />
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto p-4">
              {/* Navigation */}
              <div>
                <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Pages
                </p>
                <nav className="mt-2 space-y-1">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const active = activeView === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => switchView(item.id)}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition ${
                          active
                            ? 'bg-slate-900 text-white dark:bg-blue-600'
                            : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>

              {/* Active Logged-In Session Shortcut */}
              {currentUser && onReturnToDashboard && (
                <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-900/60 dark:bg-blue-950/40">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-300">
                    Signed In · {currentUser.role}
                  </p>
                  <p className="mt-0.5 truncate text-sm font-bold text-slate-900 dark:text-white">
                    {currentUser.name}
                  </p>
                  <div className="mt-2.5 flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onReturnToDashboard();
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      <LayoutDashboard className="h-3.5 w-3.5" />
                      {currentUser.role === 'founder' ? 'Open Admin' : 'My Dashboard'}
                    </button>
                    {onLogout && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onLogout();
                        }}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        title="Sign Out"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Login Portals */}
              <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Login Portals
                </p>
                <div className="mt-2 space-y-1">
                  {(
                    [
                      { role: 'founder' as UserRole, label: 'Founder Login', icon: ShieldCheck },
                      { role: 'institute' as UserRole, label: 'Institute Login', icon: Building2 },
                      { role: 'teacher' as UserRole, label: 'Teacher Login', icon: Users },
                      {
                        role: 'student' as UserRole,
                        label: 'Student / Parent Login',
                        icon: GraduationCap,
                      },
                    ]
                  ).map((p) => {
                    const Icon = p.icon;
                    return (
                      <button
                        key={p.role}
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenPortal(p.role);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                          {p.label}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Published Forms */}
              {publicForms.length > 0 && (
                <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                  <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Registration Forms
                  </p>
                  <div className="mt-2 space-y-1">
                    {publicForms.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenPublicForm(f.slug);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <span className="flex items-center gap-2 truncate">
                          <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span className="truncate">{f.title}</span>
                        </span>
                        <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {/* Device Layout & App Settings inside Drawer */}
              <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
                <p className="mb-2 px-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Device Layout &amp; Settings
                </p>
                <div className="keep-grid-cols grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'phone', label: 'Phone', icon: Smartphone },
                      { id: 'tablet', label: 'Tablet', icon: Tablet },
                      { id: 'desktop', label: 'Desktop', icon: Monitor },
                    ] as { id: DeviceModeSetting; label: string; icon: React.FC<{ className?: string }> }[]
                  ).map((m) => {
                    const Icon = m.icon;
                    const active = effectiveMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setSelectedMode(m.id);
                          setMenuOpen(false);
                        }}
                        className={`flex min-h-[40px] items-center justify-center gap-1 rounded-lg text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-slate-900 text-white dark:bg-blue-600'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {m.label}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setSettingsOpen(true);
                  }}
                  className="mt-2 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200"
                >
                  <Settings className="h-3.5 w-3.5" />
                  Open Full App Settings
                </button>
              </div>
            </div>

            <div className="border-t border-slate-200 px-5 py-3.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <p className="font-semibold text-slate-800 dark:text-slate-200">
                Mohammed Suhaib Ulla
              </p>
              <p className="text-[11px]">Founder & Developer</p>
            </div>
          </aside>
        </div>
      )}

      {/* =====================================================================
          VIEW 1: HOME PAGE — CLEAN PLATFORM SUMMARY DASHBOARD ONLY
         ===================================================================== */}
      {activeView === 'home' && (
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                Platform Dashboard
              </h1>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Live overview of institutions, faculty, students, and classroom activity on EDU by DeenJourney.
              </p>
            </div>
            <button
              type="button"
              onClick={loadPublicDashboard}
              disabled={statsLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${statsLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {/* Primary KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                label: 'Institutions',
                value: stats.institutes,
                sub: `${stats.approvedInstitutes} approved`,
                icon: Building2,
              },
              {
                label: 'Teachers',
                value: stats.teachers,
                sub: 'Registered educators',
                icon: Users,
              },
              {
                label: 'Students',
                value: stats.students,
                sub: 'Enrolled learners',
                icon: GraduationCap,
              },
              {
                label: 'Classrooms',
                value: stats.classrooms,
                sub: `${stats.liveUsersOnline} active now`,
                icon: Video,
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {card.label}
                    </p>
                    <Icon className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  </div>
                  <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {statsLoading ? '—' : card.value}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{card.sub}</p>
                </div>
              );
            })}
          </div>

          {/* Secondary Academic Metrics */}
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Recorded Lessons', value: stats.recordings, icon: Film },
              { label: 'Homework Assignments', value: stats.homework, icon: BookOpen },
              { label: 'AI Problems Solved', value: stats.aiCalls, icon: Calculator },
              { label: 'Open Admission Forms', value: stats.publishedForms, icon: FileText },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{item.label}</p>
                    <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                      {statsLoading ? '—' : item.value}
                    </p>
                  </div>
                  <Icon className="h-4 w-4 text-slate-400" />
                </div>
              );
            })}
          </div>

          {/* Directory Switcher Buttons */}
          {(() => {
            const independentTeachers = registeredTeachers.filter(
              (t) => t.isIndependent || t.instituteName === 'Independent'
            );
            const openInstituteHiring = () => {
              if (currentUser?.role === 'institute' && onReturnToDashboard) {
                onReturnToDashboard();
              } else {
                onOpenPortal('institute');
              }
            };
            const directoryButtons: {
              id: 'institutes' | 'teachers' | 'students' | 'hire';
              label: string;
              count: number;
              icon: React.FC<{ className?: string }>;
            }[] = [
              {
                id: 'institutes',
                label: 'Institutions',
                count: recentInstitutes.length,
                icon: Building2,
              },
              {
                id: 'teachers',
                label: 'Teachers',
                count: registeredTeachers.length,
                icon: Users,
              },
              {
                id: 'students',
                label: 'Students',
                count: registeredStudents.length,
                icon: GraduationCap,
              },
              {
                id: 'hire',
                label: 'Hire Independent Teachers',
                count: independentTeachers.length,
                icon: Briefcase,
              },
            ];

            return (
              <div className="mt-6 space-y-4">
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {directoryButtons.map((btn) => {
                    const Icon = btn.icon;
                    const active = homeDirectoryTab === btn.id;
                    return (
                      <button
                        key={btn.id}
                        type="button"
                        onClick={() => setHomeDirectoryTab(btn.id)}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-left text-sm font-semibold transition ${
                          active
                            ? 'border-slate-900 bg-slate-900 text-white shadow-sm dark:border-blue-600 dark:bg-blue-600'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <Icon className="h-4 w-4 shrink-0" />
                          <span className="truncate">{btn.label}</span>
                        </span>
                        <span
                          className={`shrink-0 font-mono text-xs tabular-nums ${
                            active ? 'text-slate-200 dark:text-blue-100' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {statsLoading ? '—' : btn.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Selected Directory Card */}
                {homeDirectoryTab === 'institutes' && (
                  <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Registered Institutions
                      </h2>
                      <span className="font-mono text-xs tabular-nums text-slate-500">
                        {stats.approvedInstitutes} approved
                      </span>
                    </div>
                    {recentInstitutes.length === 0 ? (
                      <div className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                        No approved institutions registered yet. Use the menu at the top left to open a portal or submit a registration form.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                            <tr>
                              <th className="px-5 py-3 font-medium">Institution</th>
                              <th className="px-5 py-3 font-medium">Plan</th>
                              <th className="px-5 py-3 text-right font-medium">Joined</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {recentInstitutes.map((inst) => (
                              <tr key={inst.id}>
                                <td className="px-5 py-3 font-medium text-slate-900 dark:text-white">
                                  {inst.name}
                                </td>
                                <td className="px-5 py-3 text-xs capitalize text-slate-600 dark:text-slate-300">
                                  {inst.plan}
                                </td>
                                <td className="px-5 py-3 text-right font-mono text-xs text-slate-500 tabular-nums">
                                  {new Date(inst.createdAt).toLocaleDateString()}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {homeDirectoryTab === 'teachers' && (
                  <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Registered Teachers
                      </h2>
                      <span className="font-mono text-xs tabular-nums text-slate-500">
                        {registeredTeachers.length} active
                      </span>
                    </div>
                    {registeredTeachers.length === 0 ? (
                      <div className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                        No approved teachers registered yet.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                            <tr>
                              <th className="px-5 py-3 font-medium">Teacher</th>
                              <th className="px-5 py-3 font-medium">Institution</th>
                              <th className="px-5 py-3 text-right font-medium">Joined</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {registeredTeachers.map((teacher) => (
                              <tr key={teacher.id}>
                                <td className="px-5 py-3 font-medium text-slate-900 dark:text-white">
                                  {teacher.name}
                                </td>
                                <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-300">
                                  {teacher.instituteName}
                                </td>
                                <td className="px-5 py-3 text-right font-mono text-xs tabular-nums text-slate-500">
                                  {new Date(teacher.createdAt).toLocaleDateString()}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {homeDirectoryTab === 'students' && (
                  <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Registered Students (Student IDs)
                      </h2>
                      <span className="font-mono text-xs tabular-nums text-slate-500">
                        {registeredStudents.length} active
                      </span>
                    </div>
                    {registeredStudents.length === 0 ? (
                      <div className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                        No approved students registered yet.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                            <tr>
                              <th className="px-5 py-3 font-medium">Student ID</th>
                              <th className="px-5 py-3 text-right font-medium">Joined</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {registeredStudents.map((st) => (
                              <tr key={st.studentId}>
                                <td className="px-5 py-3 font-mono text-xs font-medium tabular-nums text-slate-900 dark:text-white">
                                  {st.studentId}
                                </td>
                                <td className="px-5 py-3 text-right font-mono text-xs tabular-nums text-slate-500">
                                  {new Date(st.createdAt).toLocaleDateString()}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {homeDirectoryTab === 'hire' && (
                  <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
                      <div>
                        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                          Independent Teachers Available for Hiring
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          Institutions can send hiring offers with monthly salary. Every offer requires Admin approval before the teacher receives their Official Offer Letter.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={openInstituteHiring}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                      >
                        <Briefcase className="h-3.5 w-3.5" />
                        {currentUser?.role === 'institute'
                          ? 'Open Hiring Desk'
                          : 'Institute Hiring Portal'}
                      </button>
                    </div>
                    {independentTeachers.length === 0 ? (
                      <div className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                        No independent teachers are currently available for hire.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                            <tr>
                              <th className="px-5 py-3 font-medium">Teacher</th>
                              <th className="px-5 py-3 font-medium">Availability</th>
                              <th className="px-5 py-3 font-medium">Joined</th>
                              <th className="px-5 py-3 text-right font-medium">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {independentTeachers.map((teacher) => (
                              <tr key={teacher.id}>
                                <td className="px-5 py-3 font-medium text-slate-900 dark:text-white">
                                  {teacher.name}
                                </td>
                                <td className="px-5 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                                  Independent · Open to Offers
                                </td>
                                <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-500">
                                  {new Date(teacher.createdAt).toLocaleDateString()}
                                </td>
                                <td className="px-5 py-3 text-right">
                                  <button
                                    type="button"
                                    onClick={openInstituteHiring}
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                                  >
                                    Send Offer
                                    <ArrowRight className="h-3 w-3" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3 text-center text-xs text-slate-500 dark:text-slate-400">
            <span>
              EDU by DeenJourney — Founded &amp; Developed by{' '}
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Mohammed Suhaib Ulla
              </span>
            </span>
            <span className="text-slate-300 dark:text-slate-700">•</span>
            <button
              type="button"
              onClick={() => switchView('privacy')}
              className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline dark:text-blue-400"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Privacy Policy &amp; Conduct Rules
            </button>
          </div>
        </main>
      )}

      {/* =====================================================================
          VIEW 1B: DEDICATED APPROVAL TRACKING SYSTEM
         ===================================================================== */}
      {activeView === 'track_approval' && (
        <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
          <ApprovalTrackerSection onOpenRolePortal={onOpenPortal} />
        </main>
      )}

      {/* =====================================================================
          VIEW 2: ONLINE CLASSES & GOOGLE MEET HUB (LOGIN & APPROVAL GATED)
         ===================================================================== */}
      {activeView === 'online_class' &&
        (!currentUser || currentUser.role === 'fee_admin' ? (
          renderLoginApprovalGate('Online Classes')
        ) : (
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                Online Classes & Google Meet
              </h1>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Start a live Google Meet video call immediately, share the link with students, and teach on EDU by DeenJourney’s Advanced Smart Whiteboard.
              </p>
            </div>
            <button
              type="button"
              onClick={() => switchView('whiteboard')}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <PenTool className="h-4 w-4" />
              Open Advanced Whiteboard
            </button>
          </div>

          <div className="grid gap-5 lg:grid-cols-12">
            {/* Instant Google Meet Launcher */}
            <div className="rounded-xl border border-emerald-200 bg-white p-6 shadow-xs lg:col-span-7 dark:border-emerald-900/50 dark:bg-slate-900">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                  <Video className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Start an Instant Google Meet Class
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    Generate a real Google Meet room link using your Google account. Open Google Meet in its tab for live video & audio, and teach simultaneously on EDU by DeenJourney’s Smart Whiteboard.
                  </p>
                </div>
              </div>

              {meetError && (
                <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                  {meetError}
                </div>
              )}

              {!instantMeetUri ? (
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleStartInstantMeet}
                    disabled={creatingMeet}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {creatingMeet ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Video className="h-4 w-4" />
                    )}
                    {creatingMeet ? 'Creating Google Meet Room...' : 'Create Live Google Meet Link'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPortal('teacher')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Schedule in Teacher Portal
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <div className="mt-5 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                      Google Meet Room Ready
                    </span>
                    <button
                      type="button"
                      onClick={handleStartInstantMeet}
                      disabled={creatingMeet}
                      className="text-xs font-medium text-emerald-700 underline dark:text-emerald-400"
                    >
                      Generate New Link
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="flex-1 truncate rounded-lg border border-emerald-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 dark:border-emerald-800 dark:bg-slate-900 dark:text-slate-200">
                      {instantMeetUri}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopyMeetLink(instantMeetUri)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      {copiedMeet ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" /> Copy Link
                        </>
                      )}
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <a
                      href={instantMeetUri}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Join Google Meet Call
                    </a>
                    <button
                      type="button"
                      onClick={() => switchView('whiteboard')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600"
                    >
                      <PenTool className="h-3.5 w-3.5" />
                      Open Whiteboard Alongside Meet
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Classroom Portals Card */}
            <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Full Managed Online Classrooms
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Sign into your portal to save boards, record lessons to Google Drive, track attendance, and assign AI homework.
                </p>
                <div className="mt-4 space-y-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenPortal('teacher')}
                    className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-4 py-3 text-left transition hover:border-blue-400 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    <div className="flex items-center gap-3">
                      <Users className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          Teacher Portal
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Create classes, attach Google Meet, live whiteboard & recordings
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-slate-400" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenPortal('student')}
                    className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-4 py-3 text-left transition hover:border-blue-400 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    <div className="flex items-center gap-3">
                      <GraduationCap className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          Student & Parent Portal
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Join live classes by Room Code, open Google Meet, or view Parent Report
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-slate-400" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Active & Scheduled Classrooms */}
          <div className="mt-6 rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Active & Scheduled Online Classrooms
              </h2>
              <span className="font-mono text-xs text-slate-500">
                {liveClassrooms.length} classroom{liveClassrooms.length === 1 ? '' : 's'}
              </span>
            </div>

            {liveClassrooms.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No scheduled classrooms yet. Click <strong>Create Live Google Meet Link</strong> above or open the Teacher Portal to start a classroom.
              </div>
            ) : (
              <div className="grid gap-4 p-5 md:grid-cols-2">
                {liveClassrooms.map((cls) => (
                  <div
                    key={cls.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                          ROOM: {cls.roomCode}
                        </span>
                        <span>{cls.subject}</span>
                      </div>
                      <h3 className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                        {cls.title}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">Teacher: {cls.hostName}</p>
                      {cls.scheduledAt && (
                        <p className="mt-1 inline-flex items-center gap-1 text-xs text-slate-500">
                          <Calendar className="h-3 w-3" />
                          {new Date(cls.scheduledAt).toLocaleString()}
                        </p>
                      )}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                      {cls.meetUri && (
                        <a
                          href={cls.meetUri}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <Video className="h-3.5 w-3.5" />
                          Join Google Meet
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenPortal('student')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600"
                      >
                        Enter via Student Portal
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </main>
        ))}

      {/* =====================================================================
          VIEW 3: FULL ADVANCED SMART WHITEBOARD STUDIO (LOGIN & APPROVAL GATED)
         ===================================================================== */}
      {activeView === 'whiteboard' &&
        (!currentUser || currentUser.role === 'fee_admin' ? (
          renderLoginApprovalGate('Advanced Smart Whiteboard')
        ) : (
          <AdvancedWhiteboard
            initialMeetUri={instantMeetUri}
            onMeetCreated={setInstantMeetUri}
            onExit={() => switchView('home')}
          />
        ))}

      {/* =====================================================================
          VIEW 3B: EXPLAIN PPT STUDIO (LOGIN & APPROVAL GATED)
         ===================================================================== */}
      {activeView === 'explain_ppt' &&
        (!currentUser || currentUser.role === 'fee_admin' ? (
          renderLoginApprovalGate('Explain PPT & PDF Studio')
        ) : (
          <div className="p-2 sm:p-4">
            <PptExplainerStudio onBack={() => switchView('home')} />
          </div>
        ))}

      {activeView === 'science_lab' &&
        (!currentUser || currentUser.role === 'fee_admin' ? (
          renderLoginApprovalGate('Virtual Science Lab')
        ) : (
          <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
            <VirtualScienceLab />
          </main>
        ))}

      {/* =====================================================================
          VIEW 3C: PRIVACY POLICY & CONDUCT GOVERNANCE
         ===================================================================== */}
      {activeView === 'privacy' && (
        <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
          <PrivacyPolicyContent onBack={() => switchView('home')} />
        </main>
      )}

      {/* =====================================================================
          VIEW 3: PLATFORM FEATURES
         ===================================================================== */}
      {activeView === 'features' && (
        <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Platform Features
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Everything schools, teachers, students, and parents need in one platform.
          </p>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {[
              {
                title: 'Smart Canvas & Geometry Tools',
                body: 'Whiteboard, green chalkboard, slate board, blueboard, coordinate plane, ruler, protractor, compass, set square, 3D solids, graph plotter, and automatic shape recognition.',
              },
              {
                title: 'AI Mathematics Solver & Teaching Assistant',
                body: 'Reads handwritten equations on the board, shows step-by-step solutions, explains in simple English or Hindi, checks mistakes, and builds quizzes, lesson plans, and diagrams.',
              },
              {
                title: 'Google Meet & Lesson Recordings',
                body: 'Creates and stores real Google Meet room links per class and records whiteboard + microphone narration to Google Drive or EDU by DeenJourney Cloud Archive.',
              },
              {
                title: 'Homework, Attendance & Parent Reports',
                body: 'Generate homework from board content, grade submissions, log verified live/manual attendance with CSV/PDF export, and share a unique Parent Access Key so parents can monitor progress.',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  {item.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </main>
      )}

      {/* =====================================================================
          VIEW 4: PRICING PLANS (LIVE EDITABLE FROM FOUNDER ADMIN)
         ===================================================================== */}
      {activeView === 'pricing' && (
        <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                Plans &amp; Pricing
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Flexible plans for independent teachers, coaching academies, and full schools.
              </p>
            </div>
            {currentUser?.role === 'founder' && onReturnToDashboard && (
              <button
                type="button"
                onClick={onReturnToDashboard}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300"
              >
                <Tag className="h-3.5 w-3.5" />
                Edit Pricing in Founder Admin
              </button>
            )}
          </div>

          {/* Live Promotional Offer Banner */}
          {pricingConfig.offerBannerEnabled && pricingConfig.offerBannerText && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/40">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
                  <Tag className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-bold text-emerald-950 dark:text-emerald-100">
                    {pricingConfig.offerBannerText}
                  </p>
                  {pricingConfig.offerExpiry && (
                    <p className="text-xs text-emerald-700 dark:text-emerald-300">
                      {pricingConfig.offerExpiry}
                    </p>
                  )}
                </div>
              </div>
              {pricingConfig.offerCode && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs dark:border-emerald-800 dark:bg-slate-900">
                  <span className="text-slate-500">Offer Code:</span>
                  <span className="font-mono font-bold tracking-wider text-emerald-700 dark:text-emerald-300">
                    {pricingConfig.offerCode}
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="mt-6 grid gap-5 md:grid-cols-3">
            {pricingConfig.plans.map((plan) => (
              <div
                key={plan.id || plan.name}
                className={`relative flex flex-col justify-between rounded-xl border bg-white p-6 dark:bg-slate-900 ${
                  plan.highlighted
                    ? 'border-blue-500 shadow-md ring-1 ring-blue-500/15 dark:border-blue-500'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                      {plan.note}
                    </p>
                    {plan.offerActive && plan.offerBadge && (
                      <span className="rounded-md bg-emerald-600 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
                        {plan.offerBadge}
                      </span>
                    )}
                  </div>
                  <h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                    {plan.name}
                  </h2>
                  <div className="mt-2 flex flex-wrap items-baseline gap-2">
                    <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white">
                      {plan.price}
                    </p>
                    {plan.offerActive && plan.originalPrice && (
                      <span className="font-mono text-sm font-medium text-slate-400 line-through">
                        {plan.originalPrice}
                      </span>
                    )}
                  </div>
                  <ul className="mt-5 space-y-2 text-sm text-slate-600 dark:text-slate-300">
                    {plan.features.map((ft, idx) => (
                      <li key={`${plan.id}-ft-${idx}`} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        <span>{ft}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenPortal(plan.role)}
                  className={`mt-6 w-full rounded-lg py-2.5 text-xs font-semibold text-white transition ${
                    plan.highlighted
                      ? 'bg-blue-600 hover:bg-blue-700'
                      : 'bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700'
                  }`}
                >
                  {plan.cta}
                </button>
              </div>
            ))}
          </div>
        </main>
      )}

      {/* =====================================================================
          VIEW 5: ABOUT DEVELOPER & FOUNDER
         ===================================================================== */}
      {activeView === 'founder' && (
        <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              About Developer & Founder
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold text-slate-900 dark:text-white">
              Mohammed Suhaib Ulla
            </h1>
            <p className="mt-1 text-sm font-medium text-slate-500">
              Founder, Architect & Lead Developer of EDU by DeenJourney
            </p>
            <div className="mt-5 space-y-4 border-t border-slate-200 pt-5 text-sm leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-300">
              <p>
                EDU by DeenJourney was created and developed by{' '}
                <strong className="font-semibold text-slate-900 dark:text-white">
                  Mohammed Suhaib Ulla
                </strong>{' '}
                to bring an all-in-one smart digital whiteboard, AI mathematics solver, classroom
                management system, and parent reporting portal to teachers and educational
                institutions.
              </p>
              <p>
                By uniting real-time interactive boards, Google Meet integration, attendance
                records, homework grading, custom admission forms, and dedicated Founder, Institute,
                Teacher, Student, and Parent access in one platform, EDU by DeenJourney simplifies digital
                teaching from end to end.
              </p>
            </div>
          </div>
        </main>
      )}

      {/* =====================================================================
          VIEW 6: CONTACT
         ===================================================================== */}
      {activeView === 'contact' && (
        <main className="mx-auto max-w-lg px-4 py-10 sm:px-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Contact EDU by DeenJourney
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Send an enquiry directly to Mohammed Suhaib Ulla’s Founder Dashboard.
            </p>

            {cSent ? (
              <div className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
                Thank you — your message has been received.
              </div>
            ) : (
              <form onSubmit={handleContactSubmit} className="mt-5 space-y-4">
                {cErr && <p className="text-xs text-red-600">{cErr}</p>}
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Name
                  </label>
                  <input
                    type="text"
                    required
                    value={cName}
                    onChange={(e) => setCName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Email
                  </label>
                  <input
                    type="email"
                    required
                    value={cEmail}
                    onChange={(e) => setCEmail(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    School or Institute (Optional)
                  </label>
                  <input
                    type="text"
                    value={cOrg}
                    onChange={(e) => setCOrg(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Message
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={cMsg}
                    onChange={(e) => setCMsg(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <button
                  type="submit"
                  disabled={cSending}
                  className="w-full rounded-lg bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600"
                >
                  {cSending ? 'Sending...' : 'Send Message'}
                </button>
              </form>
            )}
          </div>
        </main>
      )}
      </div>
    </div>
  );
};
