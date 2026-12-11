import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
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
  HelpCircle,
  Home,
  IdCard,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Menu,
  MessageCircle,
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
import { PublicIdCardVerificationPage } from './edu/PublicIdCardVerificationPage';
import { PrivacyPolicyContent } from './edu/PrivacyPolicyView';
import {
  buildEmailUrl,
  buildPlanInquiryMessage,
  buildWhatsAppUrl,
  DEFAULT_INQUIRY_EMAIL,
  DEFAULT_WHATSAPP_PRIMARY,
  DEFAULT_WHATSAPP_SECONDARY,
  formatDisplayPhone,
  isPlanFree,
  PlanContactModal,
} from './edu/PlanContactModal';
import { FloatingWhatsAppWidget } from './edu/FloatingWhatsAppWidget';
import { PublicFaqSection } from './edu/PublicFaqSection';
import { TrialBookingCalendar } from './edu/TrialBookingCalendar';
import { CourseFeeCalculator } from './edu/CourseFeeCalculator';
import { PublicScholarshipPortal } from './edu/PublicScholarshipPortal';
import { DeviceModeQuickSwitcher } from './edu/AppSettingsModal';
import { ViewTransition } from './edu/ViewTransition';
import { BrandLogo, BRAND_NAME } from './BrandLogo';
import { apiFetch } from '../lib/api';
import { useDeviceLayout, type DeviceModeSetting } from '../lib/deviceLayout';
import { useEscapeKey } from '../lib/keyboardShortcuts';
import { getAccessToken, googleSignIn } from '../lib/firebase';
import { createGoogleMeetSpace } from '../lib/googleWorkspace';
import type {
  AuthUser,
  Classroom,
  CustomForm,
  FounderCmsSubTab,
  PricingConfig,
  PricingPlanConfig,
  SiteContentConfig,
  UserRole,
} from '../types';

interface PublicSiteProps {
  darkMode: boolean;
  onToggleDark: () => void;
  onOpenPortal: (role: UserRole) => void;
  onOpenPublicForm: (slug: string) => void;
  currentUser?: AuthUser | null;
  initialView?: string;
  initialVerifyCode?: string;
  onReturnToDashboard?: () => void;
  onOpenFounderEditor?: (subTab: FounderCmsSubTab) => void;
  onLogout?: () => void;
}

type PublicView =
  | 'home'
  | 'free_classes'
  | 'fee_calculator'
  | 'scholarships'
  | 'faq'
  | 'directory'
  | 'track_approval'
  | 'verify_id'
  | 'verify_cert'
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
  'free_classes',
  'fee_calculator',
  'scholarships',
  'faq',
  'directory',
  'track_approval',
  'verify_id',
  'verify_cert',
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
  initialVerifyCode,
  onReturnToDashboard,
  onOpenFounderEditor,
  onLogout,
}) => {
  const [activeView, setActiveView] = useState<PublicView>(() =>
    initialView && VALID_PUBLIC_VIEWS.has(initialView as PublicView)
      ? (initialView as PublicView)
      : 'home'
  );
  const [menuOpen, setMenuOpen] = useState(false);

  const [selectedPaidPlan, setSelectedPaidPlan] = useState<PricingPlanConfig | null>(null);
  const [pricingConfig, setPricingConfig] = useState<PricingConfig>({
    offerBannerEnabled: false,
    offerBannerText: '',
    offerCode: '',
    offerExpiry: '',
    whatsappPrimary: DEFAULT_WHATSAPP_PRIMARY,
    whatsappSecondary: DEFAULT_WHATSAPP_SECONDARY,
    inquiryEmail: DEFAULT_INQUIRY_EMAIL,
    plans: [
      {
        id: 'educator-free',
        name: 'Educator Free',
        note: 'For individual teachers & free starters',
        price: '$0',
        originalPrice: '',
        offerBadge: '',
        offerActive: false,
        isFree: true,
        highlighted: false,
        features: [
          'Full Smart Whiteboard, Explain PPT & Math Tools',
          '40 daily AI Solver & Assistant calls',
          'Online & Offline Smart Board classroom ready',
          'Homework, attendance & parent reports',
        ],
        cta: 'Start Free Now',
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
        isFree: false,
        highlighted: true,
        features: [
          'Dedicated Institute Admin Portal',
          'Up to 30 teachers & unlimited classes',
          '250 daily AI calls across faculty',
          'Monthly attendance & Excel/PDF export',
        ],
        cta: 'Get Plan on WhatsApp',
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
        isFree: false,
        highlighted: false,
        features: [
          'Multi-campus administration',
          'Custom daily AI quotas',
          'Custom admission & hiring form flows',
          'Direct onboarding support',
        ],
        cta: 'Discuss Custom Plan on WhatsApp',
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

  const [siteContent, setSiteContent] = useState<SiteContentConfig>({
    announcementEnabled: false,
    announcementText: '',
    heroEyebrow: 'Online & Offline Smart Learning · EDU by DeenJourney',
    heroTitle: 'Simple, interactive classrooms for students, teachers, and schools',
    heroSubtitle:
      'Join a free live demo class, estimate monthly tuition, verify official ID cards and certificates, or sign into your learning portal — all from one clean place.',
    primaryCtaLabel: 'See Free Classes & Book Trial',
    secondaryCtaLabel: 'Student / Parent Portal',
    freeClassesHeading: 'Free Trial Classes & Free Starter Access',
    freeClassesSubtitle:
      'Reserve a free seat in an upcoming live demo session or register directly on our Free plan — no payment required.',
    contactHeading: 'Contact EDU by DeenJourney',
    contactSubtitle:
      'Reach our Founder & Admissions Desk via WhatsApp, email, or the enquiry form below.',
    officeAddress: 'EDU by DeenJourney · Karnataka, India',
    supportHours: 'Mon – Sat, 9:00 AM – 8:00 PM IST',
    footerTagline: 'EDU by DeenJourney — Smart Online & Offline Learning Platform',
  });

  const loadPricing = () => {
    apiFetch<{ pricing: PricingConfig }>('/api/public/pricing')
      .then((res) => {
        if (res?.pricing?.plans?.length) setPricingConfig(res.pricing);
      })
      .catch(() => {});
  };

  const loadSiteContent = () => {
    apiFetch<{ content: SiteContentConfig }>('/api/public/site-content')
      .then((res) => {
        if (res?.content) setSiteContent(res.content);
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
      apiFetch<{ content: SiteContentConfig }>('/api/public/site-content').catch(() => ({ content: null })),
    ])
      .then(([statRes, formRes, clsRes, prcRes, siteRes]) => {
        if (statRes.stats) setStats(statRes.stats);
        setRecentInstitutes(statRes.recentInstitutes || []);
        setRegisteredTeachers(statRes.registeredTeachers || []);
        setRegisteredStudents(statRes.registeredStudents || []);
        setPublicForms(formRes.forms || []);
        setLiveClassrooms(clsRes.classrooms || []);
        if (prcRes?.pricing?.plans?.length) setPricingConfig(prcRes.pricing);
        if (siteRes?.content) setSiteContent(siteRes.content);
      })
      .catch(() => {})
      .finally(() => setStatsLoading(false));
  };

  useEffect(() => {
    loadPublicDashboard();
  }, []);

  useEffect(() => {
    if (activeView === 'home' || activeView === 'directory') loadPublicDashboard();
    if (
      activeView === 'pricing' ||
      activeView === 'free_classes' ||
      activeView === 'fee_calculator' ||
      activeView === 'scholarships' ||
      activeView === 'contact'
    ) {
      loadPricing();
      loadSiteContent();
    }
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

  const navSections: {
    title: string;
    items: { id: PublicView; label: string; icon: React.FC<{ className?: string }> }[];
  }[] = [
    {
      title: 'Explore & Fees',
      items: [
        { id: 'home', label: 'Home', icon: Home },
        { id: 'free_classes', label: 'Free Trial Classes', icon: Calendar },
        { id: 'scholarships', label: 'Scholarships (Middle-Class)', icon: GraduationCap },
        { id: 'pricing', label: 'Plans & Pricing', icon: CreditCard },
        { id: 'fee_calculator', label: 'Fee & EMI Calculator', icon: Calculator },
      ],
    },
    {
      title: 'Classroom & Tools',
      items: [
        { id: 'online_class', label: 'Online Classes (Google Meet)', icon: Video },
        { id: 'whiteboard', label: 'Advanced Whiteboard', icon: PenTool },
        { id: 'explain_ppt', label: 'Explain PPT & PDF', icon: Presentation },
        { id: 'science_lab', label: 'Virtual Science Lab', icon: FlaskConical },
        { id: 'features', label: 'Platform Features', icon: Sparkles },
      ],
    },
    {
      title: 'Verify & Directory',
      items: [
        { id: 'verify_id', label: 'Verify ID Card', icon: IdCard },
        { id: 'verify_cert', label: 'Verify Certificate', icon: Award },
        { id: 'track_approval', label: 'Track Approval Status', icon: Search },
        { id: 'directory', label: 'Institutes & Teachers Directory', icon: Building2 },
      ],
    },
    {
      title: 'About & Support',
      items: [
        { id: 'founder', label: 'About Developer & Founder', icon: User },
        { id: 'contact', label: 'Contact', icon: Mail },
        { id: 'privacy', label: 'Privacy Policy & Rules', icon: ShieldCheck },
        { id: 'faq', label: 'FAQs & Help', icon: HelpCircle },
      ],
    },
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
          isPhoneView ? 'pb-20' : 'pb-20 md:pb-0'
        } ${
          isSimulatedFrame
            ? isPhoneView
              ? 'mx-auto w-full max-w-[430px] border-x border-slate-200 shadow-2xl dark:border-slate-800'
              : isTabletView
                ? 'mx-auto w-full max-w-[920px] border-x border-slate-200 shadow-2xl dark:border-slate-800'
                : 'w-full'
            : 'w-full'
        }`}
      >
      {/* Clean Single-Row Top Bar (Mobile uses thumb-zone bottom bar instead of a double top header) */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:h-16 sm:px-6">
          <div className="flex min-w-0 shrink-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open navigation menu"
              title="Open menu"
              className="flex h-10 w-10 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => switchView('home')}
              className="flex shrink-0 items-center text-left"
              aria-label={`${BRAND_NAME} Home`}
            >
              <BrandLogo size={isPhoneView ? 'xs' : 'sm'} />
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {!isPhoneView && (
              <>
                <button
                  type="button"
                  onClick={() => switchView('free_classes')}
                  className={`hidden whitespace-nowrap md:inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                    activeView === 'free_classes'
                      ? 'bg-emerald-700 text-white shadow-sm'
                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                  }`}
                >
                  <Calendar className="h-3.5 w-3.5 shrink-0" />
                  <span>Free Classes</span>
                </button>

                <button
                  type="button"
                  onClick={() => switchView('fee_calculator')}
                  className={`hidden whitespace-nowrap md:inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                    activeView === 'fee_calculator'
                      ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <Calculator className="h-3.5 w-3.5 shrink-0" />
                  <span>Fee Calculator</span>
                </button>

                <button
                  type="button"
                  onClick={() => switchView('pricing')}
                  className={`hidden whitespace-nowrap md:inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                    activeView === 'pricing'
                      ? 'border-slate-900 bg-slate-900 text-white shadow-sm dark:border-blue-600 dark:bg-blue-600'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <CreditCard className="h-3.5 w-3.5 shrink-0" />
                  <span>Plans</span>
                </button>

                <button
                  type="button"
                  onClick={() => switchView('scholarships')}
                  className={`hidden whitespace-nowrap lg:inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                    activeView === 'scholarships'
                      ? 'border-emerald-700 bg-emerald-700 text-white shadow-sm'
                      : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-900/50'
                  }`}
                >
                  <GraduationCap className="h-3.5 w-3.5 shrink-0" />
                  <span>Scholarships</span>
                </button>

                <button
                  type="button"
                  onClick={() => switchView(activeView === 'verify_id' ? 'verify_cert' : 'verify_id')}
                  className={`hidden whitespace-nowrap lg:inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                    activeView === 'verify_id' || activeView === 'verify_cert'
                      ? 'border-amber-600 bg-amber-500 text-slate-950 shadow-sm'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <Award className="h-3.5 w-3.5 shrink-0" />
                  <span>Verify ID / Cert</span>
                </button>
              </>
            )}

            {currentUser && onReturnToDashboard ? (
              <button
                type="button"
                onClick={onReturnToDashboard}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
                title={`Return to ${currentUser.role === 'founder' ? 'Founder Admin' : 'Dashboard'}`}
              >
                <LayoutDashboard className="h-3.5 w-3.5 shrink-0" />
                <span>{currentUser.role === 'founder' ? 'Admin' : 'Dashboard'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenPortal('student')}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <User className="h-3.5 w-3.5 shrink-0" />
                <span>Sign In</span>
              </button>
            )}

            {!isPhoneView && (
              <div className="hidden md:block">
                <DeviceModeQuickSwitcher compact={false} />
              </div>
            )}

            <button
              type="button"
              onClick={onToggleDark}
              className="flex h-10 w-10 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Live Announcement Banner (Editable by Founder Admin) */}
      {siteContent.announcementEnabled && siteContent.announcementText && (
        <div className="border-b border-emerald-200 bg-emerald-600 px-4 py-2 text-center text-xs font-semibold text-white dark:border-emerald-900">
          {siteContent.announcementText}
        </div>
      )}

      {/* Founder Admin Live Edit Bar (Shown whenever Founder is signed in & browsing public site) */}
      {currentUser?.role === 'founder' && onOpenFounderEditor && (
        <div className="border-b border-blue-200 bg-blue-50/95 px-4 py-2 text-xs text-blue-950 dark:border-blue-900/60 dark:bg-blue-950/60 dark:text-blue-100">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              Founder Admin Mode — Everything on this site is live-editable
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const map: Partial<Record<PublicView, FounderCmsSubTab>> = {
                    scholarships: 'scholarship_rules',
                    pricing: 'pricing_plans',
                    fee_calculator: 'fees_emi',
                    free_classes: 'trial_classes',
                    faq: 'faqs',
                    home: 'site_content',
                    contact: 'site_content',
                  };
                  onOpenFounderEditor(map[activeView] || 'site_content');
                }}
                className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
              >
                <Settings className="h-3 w-3" />
                Edit This Page
              </button>
              <button
                type="button"
                onClick={() => onOpenFounderEditor('scholarship_rules')}
                className="rounded-md border border-blue-200 bg-white px-2 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-200"
              >
                Scholarship Rules
              </button>
              <button
                type="button"
                onClick={() => onOpenFounderEditor('pricing_plans')}
                className="rounded-md border border-blue-200 bg-white px-2 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-200"
              >
                Pricing
              </button>
              <button
                type="button"
                onClick={() => onOpenFounderEditor('fees_emi')}
                className="rounded-md border border-blue-200 bg-white px-2 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-200"
              >
                Tuition &amp; EMI
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slide-Out 3-Line Side Menu Drawer (Contains All Pages, Login Portals & Forms) */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]"
            onClick={() => setMenuOpen(false)}
          />
          <ViewTransition
            transitionKey="public-nav-drawer"
            variant="drawer-left"
            className="relative z-10 flex h-full w-76 max-w-[85vw]"
          >
          <aside className="flex h-full w-full flex-col border-r border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
              <BrandLogo size="sm" />
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-4 pb-8">
              {/* Navigation */}
              <div className="space-y-4">
                {navSections.map((section, idx) => (
                  <div
                    key={section.title}
                    className={idx > 0 ? 'border-t border-slate-100 pt-3 dark:border-slate-800/80' : ''}
                  >
                    <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {section.title}
                    </p>
                    <nav className="mt-1.5 space-y-1">
                      {section.items.map((item) => {
                        const Icon = item.icon;
                        const active = activeView === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => switchView(item.id)}
                            className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition ${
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
                ))}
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
                      {
                        role: 'student' as UserRole,
                        label: 'Student / Parent Login',
                        icon: GraduationCap,
                      },
                      { role: 'teacher' as UserRole, label: 'Teacher Login', icon: Users },
                      { role: 'institute' as UserRole, label: 'Institute Login', icon: Building2 },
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
                        className="flex min-h-[44px] w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                          {p.label}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                      </button>
                    );
                  })}
                  <div className="mt-2 border-t border-slate-100 pt-2 dark:border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenPortal('founder');
                      }}
                      className="flex min-h-[44px] w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <span className="flex items-center gap-2.5">
                        <ShieldCheck className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                        Founder Login
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                    </button>
                  </div>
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
          </ViewTransition>
        </div>
      )}

      <ViewTransition transitionKey={`${effectiveMode}:${activeView}`} variant="view">
      {/* =====================================================================
          VIEW 1: CLEAN, EASY-TO-USE HOME PAGE FOR GENERAL PUBLIC
         ===================================================================== */}
      {activeView === 'home' && (
        <main className="mx-auto max-w-5xl px-3.5 py-5 sm:px-6 sm:py-10">
          {/* Focused Hero with Immediate Free Classes Access */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-10 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              {siteContent.heroEyebrow}
            </p>
            <h1 className="mt-2 max-w-2xl font-display text-2xl font-bold leading-tight tracking-tight text-slate-900 text-balance sm:text-4xl dark:text-white">
              {siteContent.heroTitle}
            </h1>
            <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-slate-600 sm:mt-3 sm:text-base dark:text-slate-300">
              {siteContent.heroSubtitle}
            </p>

            <div className="mt-5 flex flex-col gap-2.5 sm:mt-6 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
              <button
                type="button"
                onClick={() => switchView('free_classes')}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white transition active:scale-[0.98] hover:bg-emerald-700 sm:w-auto"
              >
                <Calendar className="h-4 w-4 shrink-0" />
                <span>{siteContent.primaryCtaLabel}</span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onOpenPortal('student')}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-900 transition active:scale-[0.98] hover:bg-slate-50 sm:w-auto dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
              >
                <GraduationCap className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                <span>{siteContent.secondaryCtaLabel}</span>
              </button>
            </div>
          </section>

          {/* Clean One-Click Feature Shortcuts (Compact Tap Rows on Phone, Cards on Desktop) */}
          <section className="mt-5 sm:mt-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Explore Features
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Tap any option to open
              </span>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">
              {[
                {
                  view: 'free_classes' as PublicView,
                  title: 'Free Trial Classes',
                  desc: 'Book a free Online or Offline demo session.',
                  icon: Calendar,
                  accent: 'text-emerald-600 dark:text-emerald-400',
                  iconBg: 'bg-emerald-50 dark:bg-emerald-950/50',
                },
                {
                  view: 'scholarships' as PublicView,
                  title: 'Middle-Class Scholarships',
                  desc: 'Apply with Income & Caste (Nadakacheri) + Aadhaar.',
                  icon: GraduationCap,
                  accent: 'text-emerald-600 dark:text-emerald-400',
                  iconBg: 'bg-emerald-50 dark:bg-emerald-950/50',
                },
                {
                  view: 'fee_calculator' as PublicView,
                  title: 'Course Fee & EMI Calculator',
                  desc: 'Pick subjects and estimate monthly tuition & EMIs.',
                  icon: Calculator,
                  accent: 'text-blue-600 dark:text-blue-400',
                  iconBg: 'bg-blue-50 dark:bg-blue-950/50',
                },
                {
                  view: 'pricing' as PublicView,
                  title: 'Plans & Pricing',
                  desc: 'Start Free or activate a custom plan via WhatsApp.',
                  icon: CreditCard,
                  accent: 'text-indigo-600 dark:text-indigo-400',
                  iconBg: 'bg-indigo-50 dark:bg-indigo-950/50',
                },
                {
                  view: 'verify_cert' as PublicView,
                  title: 'Verify Certificate & ID Card',
                  desc: 'Check Official Certificates, QR codes & Photo IDs.',
                  icon: Award,
                  accent: 'text-amber-600 dark:text-amber-400',
                  iconBg: 'bg-amber-50 dark:bg-amber-950/50',
                },
                {
                  view: 'faq' as PublicView,
                  title: 'FAQs & Help',
                  desc: 'Clear answers on courses, timings & certificates.',
                  icon: HelpCircle,
                  accent: 'text-blue-600 dark:text-blue-400',
                  iconBg: 'bg-blue-50 dark:bg-blue-950/50',
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.title}
                    type="button"
                    onClick={() => switchView(card.view)}
                    className="group flex min-h-[64px] items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-left transition active:scale-[0.99] hover:border-blue-400 hover:bg-slate-50/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:flex-col sm:items-stretch sm:p-5 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-600 dark:hover:bg-slate-800/60"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3 sm:block">
                      <div className="flex shrink-0 items-center justify-between sm:mb-3">
                        <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${card.iconBg}`}>
                          <Icon className={`h-5 w-5 ${card.accent}`} />
                        </span>
                        <ArrowRight className="hidden h-4 w-4 text-slate-400 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-blue-600 sm:block dark:group-hover:text-blue-400" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                          {card.title}
                        </h3>
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {card.desc}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 sm:hidden" />
                  </button>
                );
              })}
            </div>
          </section>

          {/* Clean Portal Login Strip */}
          <section className="mt-5 rounded-xl border border-slate-200 bg-white p-4 sm:mt-6 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Sign In or Register by Role
              </h2>
              <button
                type="button"
                onClick={() => switchView('features')}
                className="compact-btn text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                See all tools →
              </button>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {(
                [
                  { role: 'student' as UserRole, label: 'Student & Parent', sub: 'Classes, scholarships & reports', icon: GraduationCap },
                  { role: 'teacher' as UserRole, label: 'Teacher', sub: 'Teach, whiteboards & batches', icon: Users },
                  { role: 'institute' as UserRole, label: 'School / Institute', sub: 'Campus, ID cards & staff', icon: Building2 },
                ]
              ).map((portal) => {
                const Icon = portal.icon;
                return (
                  <button
                    key={portal.role}
                    type="button"
                    onClick={() => onOpenPortal(portal.role)}
                    className="flex min-h-[56px] items-center justify-between gap-2 rounded-xl border border-slate-200 px-3.5 py-3 text-left transition active:scale-[0.98] hover:border-blue-400 hover:bg-slate-50 dark:border-slate-800 dark:hover:border-blue-600 dark:hover:bg-slate-800/70"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-semibold text-slate-900 dark:text-white">
                          {portal.label}
                        </span>
                        <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {portal.sub}
                        </span>
                      </span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  </button>
                );
              })}
            </div>
          </section>

          {/* Compact Community Summary Row (Full Directory moved to its own page) */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 text-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-slate-600 dark:text-slate-300">
              <span>
                <strong className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                  {statsLoading ? '—' : stats.approvedInstitutes}
                </strong>{' '}
                Institutions
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
              <span>
                <strong className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                  {statsLoading ? '—' : stats.teachers}
                </strong>{' '}
                Teachers
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
              <span>
                <strong className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                  {statsLoading ? '—' : stats.students}
                </strong>{' '}
                Students
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
              <span>
                <strong className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                  {statsLoading ? '—' : stats.classrooms}
                </strong>{' '}
                Classrooms
              </span>
            </div>
            <button
              type="button"
              onClick={() => switchView('directory')}
              className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline dark:text-blue-400"
            >
              View Directory &amp; Teacher Hiring
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3 text-center text-xs text-slate-500 dark:text-slate-400">
            <span>
              {siteContent.footerTagline || 'EDU by DeenJourney'} · Founded &amp; Developed by{' '}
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
          VIEW 1A-1: DEDICATED FREE CLASSES & TRIAL BOOKING PAGE (PUBLIC)
         ===================================================================== */}
      {activeView === 'free_classes' && (
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <button
                type="button"
                onClick={() => switchView('home')}
                className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                ← Back to Home
              </button>
              <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
                {siteContent.freeClassesHeading}
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                {siteContent.freeClassesSubtitle}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenPortal('student')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <GraduationCap className="h-3.5 w-3.5" />
                Join Free as Student
              </button>
              <button
                type="button"
                onClick={() => onOpenPortal('teacher')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <Users className="h-3.5 w-3.5" />
                Start Free as Teacher
              </button>
            </div>
          </div>

          <TrialBookingCalendar
            pricingConfig={pricingConfig}
            defaultName={currentUser?.name || ''}
            defaultEmail={currentUser?.email || ''}
          />
        </main>
      )}

      {/* =====================================================================
          VIEW 1A-2: DEDICATED COURSE FEE & INSTALLMENT CALCULATOR PAGE
         ===================================================================== */}
      {activeView === 'fee_calculator' && (
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => switchView('home')}
              className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
            >
              ← Back to Home
            </button>
            <button
              type="button"
              onClick={() => switchView('pricing')}
              className="text-xs font-semibold text-slate-700 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
            >
              View Full Plans &amp; Pricing →
            </button>
          </div>
          <CourseFeeCalculator
            pricingConfig={pricingConfig}
            onBookTrial={() => switchView('free_classes')}
            onOpenScholarship={() => switchView('scholarships')}
          />
        </main>
      )}

      {/* =====================================================================
          VIEW 1A-2B: DEDICATED MIDDLE-CLASS SCHOLARSHIPS PAGE
         ===================================================================== */}
      {activeView === 'scholarships' && (
        <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => switchView('home')}
              className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
            >
              ← Back to Home
            </button>
            <button
              type="button"
              onClick={() => switchView('fee_calculator')}
              className="text-xs font-semibold text-slate-700 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
            >
              Open Fee &amp; EMI Calculator →
            </button>
          </div>
          <PublicScholarshipPortal pricingConfig={pricingConfig} />
        </main>
      )}

      {/* =====================================================================
          VIEW 1A-3: DEDICATED FAQS & HELP PAGE
         ===================================================================== */}
      {activeView === 'faq' && (
        <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => switchView('home')}
              className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
            >
              ← Back to Home
            </button>
            <button
              type="button"
              onClick={() => switchView('free_classes')}
              className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
            >
              See Free Trial Classes →
            </button>
          </div>
          <PublicFaqSection onNavigate={(view) => switchView(view)} />
        </main>
      )}

      {/* =====================================================================
          VIEW 1A-4: DEDICATED PLATFORM DIRECTORY & STATS PAGE
         ===================================================================== */}
      {activeView === 'directory' && (
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
            <div>
              <button
                type="button"
                onClick={() => switchView('home')}
                className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                ← Back to Home
              </button>
              <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
                Institutions, Teachers &amp; Platform Directory
              </h1>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Live statistics and verified directory of institutions, educators, students, and independent teachers available for hiring.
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

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Institutions', value: stats.institutes, sub: `${stats.approvedInstitutes} approved`, icon: Building2 },
              { label: 'Teachers', value: stats.teachers, sub: 'Registered educators', icon: Users },
              { label: 'Students', value: stats.students, sub: 'Enrolled learners', icon: GraduationCap },
              { label: 'Classrooms', value: stats.classrooms, sub: `${stats.liveUsersOnline} active now`, icon: Video },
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
              { id: 'institutes', label: 'Institutions', count: recentInstitutes.length, icon: Building2 },
              { id: 'teachers', label: 'Teachers', count: registeredTeachers.length, icon: Users },
              { id: 'students', label: 'Students', count: registeredStudents.length, icon: GraduationCap },
              { id: 'hire', label: 'Hire Independent Teachers', count: independentTeachers.length, icon: Briefcase },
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
                        No approved institutions registered yet.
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
                        {currentUser?.role === 'institute' ? 'Open Hiring Desk' : 'Institute Hiring Portal'}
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
          VIEW 1C: PUBLIC OFFICIAL ID CARD & CERTIFICATE VERIFICATION
         ===================================================================== */}
      {(activeView === 'verify_id' || activeView === 'verify_cert') && (
        <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
          <PublicIdCardVerificationPage
            initialTab={activeView === 'verify_cert' ? 'certificate' : 'id_card'}
            initialCode={initialVerifyCode}
          />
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
        <main className="mx-auto max-w-6xl px-3.5 py-6 sm:px-6 sm:py-10">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <button
                type="button"
                onClick={() => switchView('home')}
                className="compact-btn text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                ← Back to Home
              </button>
              <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
                Platform Features
              </h1>
              <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-300">
                Everything students, parents, teachers, and institutions need — from free trial classes, fee &amp; EMI calculators, and Nadakacheri-verified scholarships to auto-issued official certificates, smart classrooms, and AI teaching tools.
              </p>
            </div>
            <button
              type="button"
              onClick={() => switchView('free_classes')}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
            >
              <Calendar className="h-4 w-4" />
              Book Free Trial Class
            </button>
          </div>

          <div className="mt-6 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {(
              [
                {
                  category: 'Admissions & Trials',
                  title: 'Free Trial Class Booking Calendar',
                  body: 'Visitors can browse upcoming Online and Offline demo sessions, check live seat availability, pick a subject and date, and reserve a free seat instantly.',
                  icon: Calendar,
                  accent: 'text-emerald-600 dark:text-emerald-400',
                  iconBg: 'bg-emerald-50 dark:bg-emerald-950/50',
                  actionLabel: 'Book a Free Class',
                  actionView: 'free_classes' as PublicView,
                },
                {
                  category: 'Tuition & Planning',
                  title: 'Interactive Course Fee & EMI Calculator',
                  body: 'Estimate monthly tuition and installment plans (3, 6, or 12 months) by selecting subjects, class mode, and scholarship discounts before enrolling.',
                  icon: Calculator,
                  accent: 'text-blue-600 dark:text-blue-400',
                  iconBg: 'bg-blue-50 dark:bg-blue-950/50',
                  actionLabel: 'Open Fee Calculator',
                  actionView: 'fee_calculator' as PublicView,
                },
                {
                  category: 'Financial Aid',
                  title: 'Middle-Class Scholarships (Nadakacheri & Aadhaar)',
                  body: 'Dedicated scholarship program for eligible middle-class students with Income & Caste certificate (Nadakacheri RD number) + Aadhaar verification, live status tracking, analytics charts, and CSV beneficiary export.',
                  icon: GraduationCap,
                  accent: 'text-emerald-600 dark:text-emerald-400',
                  iconBg: 'bg-emerald-50 dark:bg-emerald-950/50',
                  actionLabel: 'Explore Scholarships',
                  actionView: 'scholarships' as PublicView,
                },
                {
                  category: 'Official Credentials',
                  title: 'Auto-Issued Institute Certificates & Photo ID Cards',
                  body: 'Approved institutions automatically receive their Official Registration Certificate and Institute Admin ID Card upon login, plus QR-verifiable ID cards and certificates for students, teachers, and staff.',
                  icon: Award,
                  accent: 'text-amber-600 dark:text-amber-400',
                  iconBg: 'bg-amber-50 dark:bg-amber-950/50',
                  actionLabel: 'Verify ID / Certificate',
                  actionView: 'verify_cert' as PublicView,
                },
                {
                  category: 'Smart Teaching',
                  title: 'Advanced Whiteboard, Explain PPT & Virtual Science Lab',
                  body: 'Multi-surface board (white, chalkboard, slate, blueboard), full geometry kit (ruler, protractor, compass, 3D solids, graph plotter), interactive PPT/PDF explainer, and virtual science lab experiments.',
                  icon: PenTool,
                  accent: 'text-indigo-600 dark:text-indigo-400',
                  iconBg: 'bg-indigo-50 dark:bg-indigo-950/50',
                  actionLabel: 'Open Whiteboard Studio',
                  actionView: 'whiteboard' as PublicView,
                },
                {
                  category: 'AI Assistance',
                  title: 'AI Mathematics Solver & Teaching Assistant',
                  body: 'Reads handwritten equations directly on the board, provides step-by-step solutions in English or Hindi, spots mistakes, and generates quizzes, lesson plans, and diagrams.',
                  icon: Sparkles,
                  accent: 'text-blue-600 dark:text-blue-400',
                  iconBg: 'bg-blue-50 dark:bg-blue-950/50',
                },
                {
                  category: 'Live Learning',
                  title: 'Google Meet Live Classes & Cloud Recordings',
                  body: 'Launch and save Google Meet classroom links, collaborate in real time, and archive whiteboard + audio lessons to Google Drive or Cloud Archive for anytime revision.',
                  icon: Video,
                  accent: 'text-emerald-600 dark:text-emerald-400',
                  iconBg: 'bg-emerald-50 dark:bg-emerald-950/50',
                  actionLabel: 'Open Online Classes',
                  actionView: 'online_class' as PublicView,
                },
                {
                  category: 'Campus Operations',
                  title: 'Fee Management, Report Cards & Teacher Hiring',
                  body: 'Dedicated Fee Collector role, transparent payment receipts, digital report cards, verified attendance with CSV/PDF export, custom admission forms, and an independent teacher hiring desk.',
                  icon: Briefcase,
                  accent: 'text-indigo-600 dark:text-indigo-400',
                  iconBg: 'bg-indigo-50 dark:bg-indigo-950/50',
                  actionLabel: 'View Directory & Hiring',
                  actionView: 'directory' as PublicView,
                },
                {
                  category: 'Trust & Governance',
                  title: 'Multi-Stage Approval Tracking & Parent Access Key',
                  body: 'Track registration or offer-letter approval live with a unique Tracking ID, enforce conduct governance rules, and give parents instant progress visibility via a private Parent Access Key.',
                  icon: ShieldCheck,
                  accent: 'text-blue-600 dark:text-blue-400',
                  iconBg: 'bg-blue-50 dark:bg-blue-950/50',
                  actionLabel: 'Track Approval Status',
                  actionView: 'track_approval' as PublicView,
                },
                {
                  category: 'Accessibility',
                  title: 'Mobile-First Experience, Dark Mode & Direct WhatsApp Support',
                  body: 'Adaptive Phone, Tablet, and Desktop layouts with thumb-zone mobile navigation, Light/Dark themes, searchable FAQs, and instant WhatsApp support for plans and admissions.',
                  icon: Smartphone,
                  accent: 'text-slate-700 dark:text-slate-200',
                  iconBg: 'bg-slate-100 dark:bg-slate-800',
                  actionLabel: 'Read FAQs & Help',
                  actionView: 'faq' as PublicView,
                },
              ]
            ).map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 transition hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-700"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${item.iconBg}`}>
                        <Icon className={`h-5 w-5 ${item.accent}`} />
                      </span>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        {item.category}
                      </span>
                    </div>
                    <h2 className="mt-3.5 text-base font-bold text-slate-900 dark:text-white">
                      {item.title}
                    </h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
                      {item.body}
                    </p>
                  </div>

                  {item.actionView && item.actionLabel && (
                    <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => switchView(item.actionView!)}
                        className="compact-btn inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                      >
                        <span>{item.actionLabel}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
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

          {/* Direct WhatsApp & Email Activation Info Bar (Zero Payment Gateways) */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="min-w-56 flex-1">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Direct Founder Activation · No Payment Gateways Required
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Start immediately on our Free plan, or tap any paid plan to message the Founder directly on WhatsApp or Email. Once confirmed personally, your plan is activated directly from Founder Admin.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <a
                href={buildWhatsAppUrl(
                  pricingConfig.whatsappPrimary || DEFAULT_WHATSAPP_PRIMARY,
                  'Assalamu Alaikum / Hello EDU by DeenJourney Founder, I would like to discuss a plan for my institute.'
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                {formatDisplayPhone(pricingConfig.whatsappPrimary || DEFAULT_WHATSAPP_PRIMARY)}
              </a>
              {(pricingConfig.whatsappSecondary || DEFAULT_WHATSAPP_SECONDARY) && (
                <a
                  href={buildWhatsAppUrl(
                    pricingConfig.whatsappSecondary || DEFAULT_WHATSAPP_SECONDARY,
                    'Assalamu Alaikum / Hello EDU by DeenJourney Founder, I would like to discuss a plan for my institute.'
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  {formatDisplayPhone(pricingConfig.whatsappSecondary || DEFAULT_WHATSAPP_SECONDARY)}
                </a>
              )}
              <a
                href={buildEmailUrl(
                  pricingConfig.inquiryEmail || DEFAULT_INQUIRY_EMAIL,
                  'EDU by DeenJourney Plan Inquiry',
                  'Hello Founder,\n\nI would like to discuss activating a plan on EDU by DeenJourney.'
                )}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Mail className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                {pricingConfig.inquiryEmail || DEFAULT_INQUIRY_EMAIL}
              </a>
            </div>
          </div>

          <div className="mt-6 grid gap-5 md:grid-cols-3">
            {pricingConfig.plans.map((plan) => {
              const free = isPlanFree(plan);
              const waPrimary = pricingConfig.whatsappPrimary || DEFAULT_WHATSAPP_PRIMARY;
              const waSecondary = pricingConfig.whatsappSecondary || DEFAULT_WHATSAPP_SECONDARY;
              const inquiryEmail = pricingConfig.inquiryEmail || DEFAULT_INQUIRY_EMAIL;
              const offerCode =
                pricingConfig.offerBannerEnabled && pricingConfig.offerCode
                  ? pricingConfig.offerCode
                  : '';
              const waMsg = buildPlanInquiryMessage({
                planName: plan.name,
                planPrice: plan.price,
                offerCode,
                name: currentUser?.name || '',
                email: currentUser?.email || '',
              });
              const waPrimaryHref = buildWhatsAppUrl(waPrimary, waMsg);
              const waSecondaryHref = waSecondary ? buildWhatsAppUrl(waSecondary, waMsg) : '';

              return (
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
                      {plan.offerActive && plan.offerBadge ? (
                        <span className="rounded-md bg-emerald-600 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
                          {plan.offerBadge}
                        </span>
                      ) : free ? (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          Free Forever
                        </span>
                      ) : (
                        <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                          WhatsApp / Email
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

                  {free ? (
                    <div className="mt-6 space-y-2">
                      <button
                        type="button"
                        onClick={() => onOpenPortal(plan.role)}
                        className="w-full rounded-lg bg-slate-900 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
                      >
                        {plan.cta || 'Start Free Now'}
                      </button>
                      <p className="text-center text-[11px] text-slate-500">
                        No payment required · Instant Free access
                      </p>
                    </div>
                  ) : (
                    <div className="mt-6 space-y-2">
                      <a
                        href={waPrimaryHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-semibold text-white transition ${
                          plan.highlighted
                            ? 'bg-emerald-600 hover:bg-emerald-700'
                            : 'bg-slate-900 hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-700'
                        }`}
                      >
                        <MessageCircle className="h-4 w-4" />
                        <span>{plan.cta || 'Get Plan on WhatsApp'}</span>
                        <ExternalLink className="h-3 w-3 opacity-80" />
                      </a>
                      <div className="grid grid-cols-2 gap-1.5">
                        {waSecondaryHref && (
                          <a
                            href={waSecondaryHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                            title={`WhatsApp Alternate: ${formatDisplayPhone(waSecondary)}`}
                          >
                            <MessageCircle className="h-3 w-3 shrink-0" />
                            <span className="truncate">WA Alt</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedPaidPlan(plan)}
                          className={`inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 ${
                            waSecondaryHref ? '' : 'col-span-2'
                          }`}
                          title={`Email ${inquiryEmail} or send request to Founder Admin`}
                        >
                          <Mail className="h-3 w-3 shrink-0 text-blue-600 dark:text-blue-400" />
                          <span className="truncate">Email / Request</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Clean Links to Dedicated Fee Calculator, Free Trial Classes & FAQs */}
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Need a subject-wise estimate or want to try a free class first?
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Use our dedicated tools to calculate monthly tuition or reserve a free trial seat.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => switchView('fee_calculator')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <Calculator className="h-3.5 w-3.5" />
                Open Fee Calculator
              </button>
              <button
                type="button"
                onClick={() => switchView('free_classes')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Calendar className="h-3.5 w-3.5" />
                Free Trial Classes
              </button>
              <button
                type="button"
                onClick={() => switchView('faq')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <HelpCircle className="h-3.5 w-3.5" />
                Read FAQs
              </button>
            </div>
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
              {siteContent.contactHeading}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {siteContent.contactSubtitle}
            </p>
            {(siteContent.officeAddress || siteContent.supportHours) && (
              <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                {siteContent.officeAddress && <p className="font-medium">{siteContent.officeAddress}</p>}
                {siteContent.supportHours && <p className="mt-0.5 text-slate-500">Hours: {siteContent.supportHours}</p>}
              </div>
            )}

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
      </ViewTransition>
      </div>

      {/* Thumb-Zone Fixed Bottom Navigation Bar (Mobile / Phone View Only) */}
      <nav
        aria-label="Mobile bottom navigation"
        className={`pb-safe no-print z-40 border-t border-slate-200 bg-white/95 px-1 pt-1 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 ${
          isSimulatedFrame
            ? isPhoneView
              ? 'sticky bottom-0 mx-auto w-full max-w-[430px]'
              : 'hidden'
            : isPhoneView
            ? 'fixed bottom-0 left-0 right-0'
            : 'fixed bottom-0 left-0 right-0 md:hidden'
        }`}
      >
        <div className="keep-grid-cols grid grid-cols-5 items-center">
          {(
            [
              {
                key: 'home',
                label: 'Home',
                icon: Home,
                active: activeView === 'home',
                onClick: () => switchView('home'),
              },
              {
                key: 'free_classes',
                label: 'Free Class',
                icon: Calendar,
                active: activeView === 'free_classes',
                onClick: () => switchView('free_classes'),
              },
              {
                key: 'fee_calculator',
                label: 'Fees',
                icon: Calculator,
                active: activeView === 'fee_calculator' || activeView === 'scholarships' || activeView === 'pricing',
                onClick: () => switchView('fee_calculator'),
              },
              {
                key: 'portal',
                label: currentUser ? 'Dashboard' : 'Login',
                icon: currentUser ? LayoutDashboard : GraduationCap,
                active: false,
                onClick: () =>
                  currentUser && onReturnToDashboard
                    ? onReturnToDashboard()
                    : onOpenPortal('student'),
              },
              {
                key: 'menu',
                label: 'More',
                icon: Menu,
                active: menuOpen,
                onClick: () => setMenuOpen(true),
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={item.onClick}
                className={`compact-btn flex min-h-[52px] flex-col items-center justify-center rounded-xl px-1 py-1 transition-colors ${
                  item.active
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span className="mt-1 max-w-full truncate text-[10px] font-semibold tracking-tight">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <PlanContactModal
        open={Boolean(selectedPaidPlan)}
        plan={selectedPaidPlan}
        pricingConfig={pricingConfig}
        defaultName={currentUser?.name || ''}
        defaultEmail={currentUser?.email || ''}
        onClose={() => setSelectedPaidPlan(null)}
        onStartFreeInstead={() => onOpenPortal(selectedPaidPlan?.role || 'institute')}
      />

      {!(
        currentUser &&
        currentUser.role !== 'fee_admin' &&
        (activeView === 'whiteboard' || activeView === 'explain_ppt')
      ) && (
        <FloatingWhatsAppWidget
          pricingConfig={pricingConfig}
          defaultName={currentUser?.name || ''}
          onViewPricing={activeView !== 'pricing' ? () => switchView('pricing') : undefined}
        />
      )}
    </div>
  );
};
