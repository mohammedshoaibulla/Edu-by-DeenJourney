import React, { useEffect, useState } from 'react';
import {
  Award,
  BadgeCheck,
  BookOpen,
  Brain,
  Briefcase,
  Building2,
  CalendarCheck,
  CalendarClock,
  Compass,
  Copy,
  ExternalLink,
  Globe,
  GraduationCap,
  IdCard,
  LogOut,
  Mail,
  MessageCircle,
  Moon,
  Plus,
  Printer,
  Receipt,
  Settings,
  Shield,
  ShieldAlert,
  Sun,
  Upload,
  UserCheck,
  UserCog,
  Users,
  UserX,
  Video,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { ConfirmModal } from './ConfirmModal';
import { AttendanceModule } from './AttendanceModule';
import { HomeworkModule } from './HomeworkModule';
import { NotificationsBell } from './NotificationsBell';
import { ClassroomBrainPanel } from './edu/ClassroomBrainPanel';
import { PrivacyAuditPanel } from './edu/PrivacyAuditPanel';
import { PrivacyPolicyContent } from './edu/PrivacyPolicyView';
import { FeeManagementPanel } from './edu/FeeManagementPanel';
import { InstituteFeeAdminsPanel } from './edu/InstituteFeeAdminsPanel';
import { ConductGovernancePanel } from './edu/ConductGovernancePanel';
import { SmartTimetablePanel } from './edu/SmartTimetablePanel';
import { ReportCardsCertificatesPanel } from './edu/ReportCardsCertificatesPanel';
import { ParentAlertsPanel } from './edu/ParentAlertsPanel';
import { LoginApprovalsPanel } from './edu/LoginApprovalsPanel';
import { TeacherHiringPanel } from './edu/TeacherHiringPanel';
import { AdminBillingCredentialsStudio } from './edu/AdminBillingCredentialsStudio';
import {
  InstitutionCertificateDocument,
  OfficialIdCardDocument,
  formatDisplayDate,
  type InstitutionCertificate,
  type OfficialIdCard,
} from './edu/OfficialDocumentsTemplates';
import { InstituteScholarshipsPanel } from './edu/InstituteScholarshipsPanel';
import { StatusBadge } from './edu/StatusBadge';
import {
  DashboardSearchBar,
  matchesSearchQuery,
  type DashboardSearchItem,
} from './edu/DashboardSearchBar';
import { EmptyStateIllustration } from './edu/EmptyStateIllustration';
import { AdaptiveDashboardShell, type AdaptiveNavItem } from './edu/AdaptiveDashboardShell';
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
import { BrandLogo } from './BrandLogo';
import type {
  AuthUser,
  Classroom,
  HomeworkAssignment,
  Institute,
  LoginApprovalRequest,
  PricingConfig,
  PricingPlanConfig,
  TeacherHiringOffer,
} from '../types';

interface InstituteDashboardProps {
  user: AuthUser;
  darkMode: boolean;
  onToggleDark: () => void;
  onOpenClassroom: (classroom: Classroom) => void;
  onExploreWebsite: (view?: string) => void;
  onLogout: () => void;
}

type InstTab =
  | 'overview'
  | 'approvals'
  | 'hiring'
  | 'academic_ai'
  | 'timetable'
  | 'fees'
  | 'scholarships'
  | 'plan_billing'
  | 'fee_admins'
  | 'conduct'
  | 'report_cards'
  | 'parent_alerts'
  | 'teachers'
  | 'students'
  | 'classrooms'
  | 'attendance'
  | 'homework'
  | 'privacy'
  | 'settings';

export const InstituteDashboard: React.FC<InstituteDashboardProps> = ({
  user,
  darkMode,
  onToggleDark,
  onOpenClassroom,
  onExploreWebsite,
  onLogout,
}) => {
  const [tab, setTab] = useState<InstTab>('overview');
  const [institute, setInstitute] = useState<Institute | null>(null);
  const [teachers, setTeachers] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [homeworkTasks, setHomeworkTasks] = useState<HomeworkAssignment[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<LoginApprovalRequest[]>([]);
  const [hiringOffers, setHiringOffers] = useState<TeacherHiringOffer[]>([]);
  const [officialCertificate, setOfficialCertificate] = useState<InstitutionCertificate | null>(null);
  const [officialIdCard, setOfficialIdCard] = useState<OfficialIdCard | null>(null);
  const [credentialPreview, setCredentialPreview] = useState<
    { kind: 'certificate'; data: InstitutionCertificate } | { kind: 'id_card'; data: OfficialIdCard } | null
  >(null);
  const [uploadingIdPhoto, setUploadingIdPhoto] = useState(false);
  const [planBillingInitialTab, setPlanBillingInitialTab] = useState<'bills' | 'certificates' | 'campus_ids'>('bills');
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Add member form
  const [memberRole, setMemberRole] = useState<'teacher' | 'student'>('teacher');
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberPassword, setMemberPassword] = useState('');
  const [removeTarget, setRemoveTarget] = useState<{
    id: string;
    name: string;
    role: 'teacher' | 'student';
  } | null>(null);

  // Create classroom form
  const [clsTitle, setClsTitle] = useState('');
  const [clsSubject, setClsSubject] = useState('Mathematics');
  const [assignedTeacherId, setAssignedTeacherId] = useState('');
  const [clsMode, setClsMode] = useState<'online' | 'offline'>('online');
  const [clsRoomLocation, setClsRoomLocation] = useState('');
  const [clsBatchTiming, setClsBatchTiming] = useState('');
  const [clsMeetUri, setClsMeetUri] = useState('');

  // Settings form
  const [instName, setInstName] = useState('');
  const [instPhone, setInstPhone] = useState('');
  const [instAddress, setInstAddress] = useState('');
  const [instPlan, setInstPlan] = useState('free');
  const [instTeachingMode, setInstTeachingMode] = useState<'online' | 'offline' | 'both'>('both');
  const [instCampusRooms, setInstCampusRooms] = useState('');
  const [instCampusTimings, setInstCampusTimings] = useState('');
  const [instSmartBoardEnabled, setInstSmartBoardEnabled] = useState(true);
  const [pricingConfig, setPricingConfig] = useState<PricingConfig>({
    offerBannerEnabled: false,
    offerBannerText: '',
    offerCode: '',
    offerExpiry: '',
    whatsappPrimary: DEFAULT_WHATSAPP_PRIMARY,
    whatsappSecondary: DEFAULT_WHATSAPP_SECONDARY,
    inquiryEmail: DEFAULT_INQUIRY_EMAIL,
    plans: [],
  });
  const [upgradeModalPlan, setUpgradeModalPlan] = useState<PricingPlanConfig | null>(null);

  const loadOverview = async () => {
    setError('');
    try {
      const [res, hwRes, appRes, offerRes, prcRes] = await Promise.all([
        apiFetch<any>('/api/institute/overview'),
        apiFetch<{ homework: HomeworkAssignment[] }>('/api/homework').catch(() => ({ homework: [] })),
        apiFetch<{ requests: LoginApprovalRequest[] }>('/api/approvals').catch(() => ({ requests: [] })),
        apiFetch<{ offers: TeacherHiringOffer[] }>('/api/hiring/offers').catch(() => ({ offers: [] })),
        apiFetch<{ pricing: PricingConfig }>('/api/public/pricing').catch(() => ({ pricing: null })),
      ]);
      setInstitute(res.institute);
      setOfficialCertificate(res.officialCertificate || null);
      setOfficialIdCard(res.officialIdCard || null);
      setTeachers(res.teachers || []);
      setStudents(res.students || []);
      setClassrooms(res.classrooms || []);
      setHomeworkTasks(hwRes.homework || []);
      setPendingApprovals(
        (appRes.requests || []).filter((r) => r.currentStage === 'institute')
      );
      setHiringOffers(offerRes.offers || []);
      if (prcRes?.pricing) setPricingConfig(prcRes.pricing);
      if (res.institute) {
        setInstName(res.institute.name || '');
        setInstPhone(res.institute.phone || '');
        setInstAddress(res.institute.address || '');
        setInstPlan(res.institute.plan || 'free');
        const mode = res.institute.teachingMode === 'online' || res.institute.teachingMode === 'offline'
          ? res.institute.teachingMode
          : 'both';
        setInstTeachingMode(mode);
        setInstCampusRooms(res.institute.campusRooms || '');
        setInstCampusTimings(res.institute.campusTimings || '');
        setInstSmartBoardEnabled(res.institute.smartBoardEnabled !== false);
        if (mode === 'offline') {
          setClsMode('offline');
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load institute dashboard.');
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handlePrintCredential = () => {
    document.body.classList.add('printing-official-document');
    const cleanup = () => {
      document.body.classList.remove('printing-official-document');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => {
      window.print();
      setTimeout(cleanup, 1200);
    }, 80);
  };

  const handleCopyCode = (label: string, code: string) => {
    if (!code) return;
    navigator.clipboard?.writeText(code).catch(() => {});
    setNotice(`${label} (${code}) copied to clipboard.`);
  };

  const handleUploadInstituteCardPhoto = async (file: File | null) => {
    if (!file || !officialIdCard) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select a PNG, JPG, or WEBP photo for your Institution ID Card.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('ID card photo must be under 5 MB.');
      return;
    }
    setUploadingIdPhoto(true);
    setError('');
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read photo file.'));
        reader.readAsDataURL(file);
      });
      const uploadRes = await apiFetch<{ url: string }>('/api/uploads', {
        method: 'POST',
        body: JSON.stringify({ fileName: file.name, dataBase64 }),
      });
      if (!uploadRes.url) throw new Error('Photo upload failed.');
      const patchRes = await apiFetch<{ card: OfficialIdCard }>(
        `/api/billing-credentials/id-cards/${encodeURIComponent(officialIdCard.id)}/photo`,
        {
          method: 'PATCH',
          body: JSON.stringify({ photoUrl: uploadRes.url }),
        }
      );
      if (patchRes.card) {
        setOfficialIdCard(patchRes.card);
        setNotice('Official Institution ID Card photo updated.');
      }
    } catch (err: any) {
      setError(err?.message || 'Could not upload ID Card photo.');
    } finally {
      setUploadingIdPhoto(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent, roleOverride: 'teacher' | 'student') => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/institute/members', {
        method: 'POST',
        body: JSON.stringify({
          name: memberName.trim(),
          email: memberEmail.trim(),
          password: memberPassword,
          role: roleOverride,
        }),
      });
      setMemberName('');
      setMemberEmail('');
      setMemberPassword('');
      setNotice(`Registered new ${roleOverride} account.`);
      await loadOverview();
    } catch (err: any) {
      setError(err?.message || 'Registration failed.');
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!removeTarget) return;
    setError('');
    try {
      const res = await apiFetch<{ message?: string }>(
        `/api/institute/members/${encodeURIComponent(removeTarget.id)}`,
        {
          method: 'DELETE',
          body: JSON.stringify({
            reason: `Removed as ${removeTarget.role} from institution by Institute Admin`,
          }),
        }
      );
      setNotice(
        res.message ||
          `${removeTarget.name} was removed and their Official App ID Card is now INVALID.`
      );
      setRemoveTarget(null);
      await loadOverview();
    } catch (err: any) {
      setError(err?.message || 'Could not remove member.');
      setRemoveTarget(null);
    }
  };

  const handleCreateClassroom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clsTitle.trim()) return;
    if (clsMode === 'offline' && !clsRoomLocation.trim()) {
      setError('Offline classrooms require a Physical Room / Hall number.');
      return;
    }
    setError('');
    try {
      await apiFetch('/api/classrooms', {
        method: 'POST',
        body: JSON.stringify({
          title: clsTitle.trim(),
          subject: clsSubject.trim() || 'General',
          assignedTeacherId: assignedTeacherId || undefined,
          classMode: clsMode,
          roomLocation: clsMode === 'offline' ? clsRoomLocation.trim() : '',
          batchTiming: clsBatchTiming.trim(),
          smartBoardMode: true,
          meetUri: clsMode === 'online' ? clsMeetUri.trim() : '',
        }),
      });
      setClsTitle('');
      setClsRoomLocation('');
      setClsBatchTiming('');
      setClsMeetUri('');
      setNotice(
        clsMode === 'offline'
          ? 'Offline campus classroom created with Smart Board whiteboard ready.'
          : 'Online classroom created and assigned.'
      );
      await loadOverview();
    } catch (err: any) {
      setError(err?.message || 'Could not create classroom.');
    }
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (instTeachingMode !== 'online' && (!instAddress.trim() || !instPhone.trim())) {
      setError('Offline and Hybrid institutions require both a Physical Campus Address and Campus Phone.');
      return;
    }
    setError('');
    try {
      await apiFetch('/api/institute/details', {
        method: 'PATCH',
        body: JSON.stringify({
          name: instName,
          phone: instPhone,
          address: instAddress,
          teachingMode: instTeachingMode,
          campusRooms: instCampusRooms.trim(),
          campusTimings: instCampusTimings.trim(),
          smartBoardEnabled: instSmartBoardEnabled,
        }),
      });
      setNotice('Institute profile & teaching mode updated.');
      await loadOverview();
    } catch (err: any) {
      setError(err?.message || 'Save failed.');
    }
  };

  const navItems: AdaptiveNavItem<InstTab>[] = [
    { id: 'overview', label: 'Institute Overview', shortLabel: 'Overview', icon: Building2 },
    {
      id: 'approvals',
      label: 'Login Approvals',
      shortLabel: 'Approvals',
      icon: UserCheck,
      badgeCount: pendingApprovals.length,
    },
    { id: 'hiring', label: 'Hire Teachers & Salary', shortLabel: 'Hiring', icon: Briefcase },
    { id: 'academic_ai', label: 'AI Academic Monitor', shortLabel: 'AI Monitor', icon: Brain },
    { id: 'timetable', label: 'Smart Timetable', shortLabel: 'Timetable', icon: CalendarClock },
    { id: 'fees', label: 'Fees & Invoices', shortLabel: 'Fees', icon: Receipt },
    { id: 'scholarships', label: 'Scholarships & CSV', shortLabel: 'Scholarships', icon: Award },
    { id: 'plan_billing', label: 'Plan Bills, Cert & IDs', shortLabel: 'Plan Bills', icon: BadgeCheck },
    { id: 'fee_admins', label: 'Fee Admins (Max 5)', shortLabel: 'Fee Admins', icon: UserCog },
    { id: 'conduct', label: 'Conduct & Parent Alerts', shortLabel: 'Conduct', icon: ShieldAlert },
    { id: 'report_cards', label: 'Report Cards & Certs', shortLabel: 'Reports', icon: Award },
    { id: 'parent_alerts', label: 'Parent Alerts & Digest', shortLabel: 'Alerts', icon: MessageCircle },
    { id: 'teachers', label: 'Teachers & Performance', shortLabel: 'Teachers', icon: Users },
    { id: 'students', label: 'Students & Admissions', shortLabel: 'Students', icon: GraduationCap },
    { id: 'classrooms', label: 'Classrooms', shortLabel: 'Classes', icon: Video },
    { id: 'attendance', label: 'Attendance Reports', shortLabel: 'Attend', icon: CalendarCheck },
    { id: 'homework', label: 'Homework Monitor', shortLabel: 'Homework', icon: BookOpen },
    { id: 'privacy', label: 'Privacy Policy & Audit', shortLabel: 'Privacy', icon: Shield },
    { id: 'settings', label: 'Details & Subscription', shortLabel: 'Details', icon: Settings },
  ];

  return (
    <>
    <AdaptiveDashboardShell
      portalSubtitle={institute?.name || 'Institute Admin'}
      brandHeader={
        <div>
          <BrandLogo size="xs" />
          <div className="mt-2 min-w-0">
            <p className="truncate font-display text-sm font-bold text-slate-900 dark:text-white">
              {institute?.name || 'Institute'}
            </p>
            <p className="text-[11px] capitalize text-slate-500">
              {institute?.status || 'active'} · {institute?.plan || 'free'} plan
            </p>
          </div>
        </div>
      }
      navItems={navItems}
      primaryPhoneTabIds={['overview', 'approvals', 'hiring', 'classrooms']}
      activeTab={tab}
      onSelectTab={(nextTab) => {
        setTab(nextTab);
        if (nextTab === 'teachers') setMemberRole('teacher');
        if (nextTab === 'students') setMemberRole('student');
      }}
      headerExtra={<NotificationsBell />}
      sidebarFooter={
        <div>
          <div className="flex items-center justify-between gap-2">
            <p className="truncate font-semibold">{user.name}</p>
            <StatusBadge
              status={institute?.status || user.status}
              accountRole="institute"
              tooltipAlign="left"
              tooltip={
                (institute?.status || user.status) === 'approved' ||
                (institute?.status || user.status) === 'active'
                  ? 'Your Institution is Founder-approved and can approve Teachers and Students.'
                  : undefined
              }
            />
          </div>
          <p className="mt-0.5 truncate text-slate-500">{user.email}</p>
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
            placeholder="Search campus classrooms, pending approvals, hiring offers, or homework..."
            items={[
              ...classrooms.map((cls): DashboardSearchItem => ({
                id: `cls_${cls.id}`,
                category: 'classroom',
                title: cls.title,
                subtitle: `${cls.subject} · Teacher: ${cls.hostName}`,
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
                title: `Approve ${req.role}: ${req.applicantName}`,
                subtitle: `Login Approval · ${req.trackingId || req.applicantEmail}`,
                badge: 'Pending Approval',
                keywords: `approval ${req.role} ${req.trackingId} ${req.applicantEmail}`,
                onSelect: () => setTab('approvals'),
              })),
              ...hiringOffers
                .filter((o) => o.status === 'pending_founder' || o.status === 'pending_teacher' || o.status === 'accepted')
                .map((offer): DashboardSearchItem => ({
                  id: `ofr_${offer.id}`,
                  category: 'task',
                  title: `${offer.status === 'accepted' ? 'Salary Payroll' : 'Hiring Offer'}: ${offer.teacherName}`,
                  subtitle: `${offer.roleTitle} · ${offer.offerCode}`,
                  badge:
                    offer.status === 'accepted'
                      ? 'Active Payroll'
                      : offer.status === 'pending_founder'
                      ? 'Pending Admin'
                      : 'Sent to Teacher',
                  keywords: `hiring salary offer ${offer.offerCode} ${offer.roleTitle}`,
                  onSelect: () => setTab('hiring'),
                })),
              ...homeworkTasks.map((hw): DashboardSearchItem => ({
                id: `hw_${hw.id}`,
                category: 'task',
                title: hw.title,
                subtitle: `Homework · ${hw.classTitle || 'Classroom'} · Due ${new Date(hw.dueDate).toLocaleDateString()}`,
                badge: 'Homework',
                keywords: `${hw.description} homework task`,
                onSelect: () => setTab('homework'),
              })),
            ]}
          />
          {institute?.status === 'pending' && (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
              Your institute registration is awaiting Founder approval. You can still configure teachers, classrooms, and admissions right now.
            </div>
          )}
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
            <LoginApprovalsPanel mode="institute" currentUser={user} onApprovedOrUpdated={loadOverview} />
          )}

          {tab === 'hiring' && (
            <TeacherHiringPanel mode="institute" />
          )}

          {tab === 'plan_billing' && (
            <AdminBillingCredentialsStudio
              mode="institute"
              initialInstituteTab={planBillingInitialTab}
            />
          )}

          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: 'Faculty Teachers', value: teachers.length },
                  { label: 'Enrolled Students', value: students.length },
                  { label: 'Active Classrooms', value: classrooms.length },
                  { label: 'Daily AI Quota', value: institute?.aiDailyLimit || 100 },
                ].map((k) => (
                  <div
                    key={k.label}
                    className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <p className="text-xs text-slate-500">{k.label}</p>
                    <p className="mt-2 font-mono text-3xl font-bold tabular-nums">{k.value}</p>
                  </div>
                ))}
              </div>

              {(officialCertificate || officialIdCard) && (
                <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/80 via-white to-blue-50/60 p-5 shadow-xs dark:border-emerald-900/50 dark:from-emerald-950/30 dark:via-slate-900 dark:to-slate-900">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        <BadgeCheck className="h-4 w-4" />
                        Official Institution Credentials Ready
                      </div>
                      <h2 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
                        Your Official Institution Certificate &amp; Institute Admin ID Card
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                        Automatically issued and verified upon institution approval &amp; sign-in. Print, save as PDF, or share verification codes anytime.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPlanBillingInitialTab('certificates');
                        setTab('plan_billing');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Open Full Credentials Desk
                    </button>
                  </div>

                  <div className="mt-4 grid gap-4 lg:grid-cols-2">
                    {officialCertificate && (
                      <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-950/70">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                                <Award className="h-5 w-5" />
                              </span>
                              <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                                  Official Institution Certificate
                                </p>
                                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                                  {officialCertificate.certificateTitle}
                                </h3>
                              </div>
                            </div>
                            <span className="font-mono text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                              {officialCertificate.status}
                            </span>
                          </div>

                          <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-900">
                            <div>
                              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                                Certificate No.
                              </p>
                              <p className="mt-0.5 font-mono font-bold text-slate-900 dark:text-white">
                                {officialCertificate.certNo}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                                Verification Code
                              </p>
                              <p className="mt-0.5 font-mono font-bold text-slate-900 dark:text-white">
                                {officialCertificate.verificationCode}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                                Authorized Plan
                              </p>
                              <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                                {officialCertificate.planName}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                                Valid Until
                              </p>
                              <p className="mt-0.5 font-mono text-slate-800 dark:text-slate-200">
                                {formatDisplayDate(officialCertificate.validUntil)}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="mt-3.5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setCredentialPreview({ kind: 'certificate', data: officialCertificate })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                          >
                            <Printer className="h-3.5 w-3.5" /> View &amp; Print Certificate
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyCode('Certificate Code', officialCertificate.verificationCode)
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            <Copy className="h-3.5 w-3.5" /> Copy Verify Code
                          </button>
                        </div>
                      </div>
                    )}

                    {officialIdCard && (
                      <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-950/70">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              {officialIdCard.photoUrl ? (
                                <img
                                  src={officialIdCard.photoUrl}
                                  alt={officialIdCard.holderName}
                                  className="h-10 w-10 shrink-0 rounded-xl border border-emerald-200 object-cover"
                                />
                              ) : (
                                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                  <IdCard className="h-5 w-5" />
                                </span>
                              )}
                              <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                                  Official Institute Admin ID Card
                                </p>
                                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                                  {officialIdCard.holderName} · {officialIdCard.designationOrRoll}
                                </h3>
                              </div>
                            </div>
                            <span className="font-mono text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                              {officialIdCard.isValid === false ? 'revoked' : 'verified'}
                            </span>
                          </div>

                          <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-900">
                            <div>
                              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                                ID Card No.
                              </p>
                              <p className="mt-0.5 font-mono font-bold text-slate-900 dark:text-white">
                                {officialIdCard.cardNo}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                                Verification Code
                              </p>
                              <p className="mt-0.5 font-mono font-bold text-slate-900 dark:text-white">
                                {officialIdCard.verificationCode}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                                Institution
                              </p>
                              <p className="mt-0.5 truncate font-medium text-slate-800 dark:text-slate-200">
                                {officialIdCard.instituteName}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                                Valid Until
                              </p>
                              <p className="mt-0.5 font-mono text-slate-800 dark:text-slate-200">
                                {formatDisplayDate(officialIdCard.validUntil)}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="mt-3.5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setCredentialPreview({ kind: 'id_card', data: officialIdCard })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                          >
                            <Printer className="h-3.5 w-3.5" /> View &amp; Print ID Card
                          </button>
                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                            <Upload className="h-3.5 w-3.5" />
                            {uploadingIdPhoto
                              ? 'Uploading...'
                              : officialIdCard.photoUrl
                              ? 'Change Photo'
                              : 'Add Photo'}
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              disabled={uploadingIdPhoto}
                              className="hidden"
                              onChange={(e) => {
                                handleUploadInstituteCardPhoto(e.target.files?.[0] || null);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyCode('ID Card Code', officialIdCard.verificationCode)
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            <Copy className="h-3.5 w-3.5" /> Copy Code
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {(tab === 'teachers' || tab === 'students') && (
            <div className="grid gap-6 lg:grid-cols-12">
              <form
                onSubmit={(e) => handleAddMember(e, tab === 'teachers' ? 'teacher' : 'student')}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <h3 className="text-sm font-semibold">
                  Register New {tab === 'teachers' ? 'Teacher' : 'Student'}
                </h3>
                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
                <input
                  type="email"
                  required
                  placeholder="Email Address"
                  value={memberEmail}
                  onChange={(e) => setMemberEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="Temporary Password (min 6 chars)"
                  value={memberPassword}
                  onChange={(e) => setMemberPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="submit"
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-blue-600"
                >
                  <Plus className="h-4 w-4" /> Add {tab === 'teachers' ? 'Teacher' : 'Student'}
                </button>
              </form>

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                    <tr>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Email</th>
                      {tab === 'students' && <th className="px-4 py-3">Parent Key</th>}
                      {tab === 'teachers' && <th className="px-4 py-3 text-right">Classes</th>}
                      {tab === 'teachers' && <th className="px-4 py-3 text-right">Homework</th>}
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(tab === 'teachers' ? teachers : students).map((m) => (
                      <tr key={m.id}>
                        <td className="px-4 py-3 font-medium">{m.name}</td>
                        <td className="px-4 py-3 text-xs text-slate-500">{m.email}</td>
                        {tab === 'students' && (
                          <td className="px-4 py-3">
                            {m.parentAccessKey ? (
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(m.parentAccessKey).catch(() => {});
                                  setNotice(`Copied parent key for ${m.name}: ${m.parentAccessKey}`);
                                }}
                                title="Click to copy Parent Access Key"
                                className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 font-mono text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300"
                              >
                                {m.parentAccessKey}
                                <Copy className="h-3 w-3" />
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        )}
                        {tab === 'teachers' && (
                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            {m.classroomCount || 0}
                          </td>
                        )}
                        {tab === 'teachers' && (
                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            {m.homeworkCount || 0}
                          </td>
                        )}
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setRemoveTarget({
                                id: m.id,
                                name: m.name,
                                role: tab === 'teachers' ? 'teacher' : 'student',
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/30"
                          >
                            <UserX className="h-3.5 w-3.5" />
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'classrooms' && (
            <div className="space-y-6">
              <form
                onSubmit={handleCreateClassroom}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Create Classroom (Online or Offline Campus)
                  </span>
                  <div className="inline-flex rounded-lg border border-slate-200 p-0.5 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => setClsMode('online')}
                      className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                        clsMode === 'online'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      Online Class
                    </button>
                    <button
                      type="button"
                      onClick={() => setClsMode('offline')}
                      className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                        clsMode === 'offline'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      Offline Campus
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    required
                    placeholder="Classroom Title (e.g. Grade 10 Physics)"
                    value={clsTitle}
                    onChange={(e) => setClsTitle(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    type="text"
                    placeholder="Subject"
                    value={clsSubject}
                    onChange={(e) => setClsSubject(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                  <select
                    value={assignedTeacherId}
                    onChange={(e) => setAssignedTeacherId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">Assign to Institute Admin</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                {clsMode === 'offline' ? (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      required
                      placeholder="Physical Room / Hall No. * (e.g. Room 204)"
                      value={clsRoomLocation}
                      onChange={(e) => setClsRoomLocation(e.target.value)}
                      className="rounded-lg border border-indigo-300 px-3 py-2 text-sm dark:border-indigo-700 dark:bg-slate-800"
                    />
                    <input
                      type="text"
                      placeholder="Batch / Class Timing (e.g. Mon–Sat 9:30 AM)"
                      value={clsBatchTiming}
                      onChange={(e) => setClsBatchTiming(e.target.value)}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                    >
                      Create Offline Class
                    </button>
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <input
                      type="url"
                      placeholder="Google Meet Link (Optional)"
                      value={clsMeetUri}
                      onChange={(e) => setClsMeetUri(e.target.value)}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2 dark:border-slate-700 dark:bg-slate-800"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-blue-600"
                    >
                      Create & Assign
                    </button>
                  </div>
                )}
                {clsMode === 'offline' && (
                  <p className="text-[11px] text-indigo-700 dark:text-indigo-300">
                    Smart Whiteboard stays ready in Offline mode so teachers can explain directly on a classroom Smart Board or projector while tracking attendance, homework, resources, and fees.
                  </p>
                )}
              </form>

              {classrooms.length === 0 ? (
                <EmptyStateIllustration
                  variant="classrooms"
                  title="No active campus classrooms"
                  description="Create your first institution classroom using the form above and assign an approved faculty member to get started."
                  steps={[
                    'Enter a classroom title and subject above',
                    'Assign one of your verified teachers',
                    'Share the generated room code with students',
                  ]}
                />
              ) : (() => {
                const filteredClassrooms = classrooms.filter((cls) =>
                  matchesSearchQuery(searchQuery, cls.title, cls.subject, cls.roomCode, cls.hostName)
                );
                if (filteredClassrooms.length === 0) {
                  return (
                    <EmptyStateIllustration
                      variant="search"
                      compact
                      title={`No classrooms match "${searchQuery.trim()}"`}
                      description="Try searching by another classroom title, subject, room code, or assigned teacher."
                      actionLabel="Clear Search Filter"
                      onAction={() => setSearchQuery('')}
                    />
                  );
                }
                return (
                  <div className="grid gap-4 md:grid-cols-2">
                    {filteredClassrooms.map((cls) => {
                      const isOffline = cls.classMode === 'offline';
                      return (
                        <div
                          key={cls.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                                  isOffline
                                    ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                                    : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                }`}
                              >
                                {isOffline ? 'Offline Campus' : 'Online'}
                              </span>
                              <p className="font-mono text-xs text-slate-500">
                                Code: {cls.roomCode} · {cls.subject}
                              </p>
                            </div>
                            <h3 className="mt-1 font-semibold">{cls.title}</h3>
                            <p className="text-xs text-slate-500">Teacher: {cls.hostName}</p>
                            {isOffline && (cls.roomLocation || cls.batchTiming) && (
                              <p className="mt-0.5 text-xs font-medium text-indigo-700 dark:text-indigo-300">
                                {cls.roomLocation}
                                {cls.batchTiming ? ` · ${cls.batchTiming}` : ''}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenClassroom(cls)}
                            className="shrink-0 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white dark:bg-blue-600"
                          >
                            {isOffline ? 'Open Smart Board' : 'Open Studio'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}

          {tab === 'attendance' && (
            <AttendanceModule user={user} classrooms={classrooms} students={students} />
          )}

          {tab === 'homework' && (
            <HomeworkModule
              user={user}
              classrooms={classrooms}
              students={students}
              searchQuery={searchQuery}
            />
          )}

          {tab === 'settings' && (
            <form
              onSubmit={handleSaveDetails}
              className="max-w-xl space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
            >
              <h2 className="text-base font-semibold">Institute Details, Teaching Mode & Subscription</h2>
              <div>
                <label className="block text-xs font-medium">Institute Name</label>
                <input
                  type="text"
                  required
                  value={instName}
                  onChange={(e) => setInstName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-medium">Institution Teaching Mode</label>
                <div className="mt-1 grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'online', label: 'Online Only' },
                      { id: 'offline', label: 'Offline Campus' },
                      { id: 'both', label: 'Both (Hybrid)' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setInstTeachingMode(opt.id)}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                        instTeachingMode === opt.id
                          ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-200'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium">
                  {instTeachingMode === 'online' ? 'Contact Phone' : 'Campus Phone *'}
                </label>
                <input
                  type="text"
                  required={instTeachingMode !== 'online'}
                  value={instPhone}
                  onChange={(e) => setInstPhone(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">
                  {instTeachingMode === 'online' ? 'City / Address' : 'Physical Campus Address *'}
                </label>
                <input
                  type="text"
                  required={instTeachingMode !== 'online'}
                  value={instAddress}
                  onChange={(e) => setInstAddress(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              {instTeachingMode !== 'online' && (
                <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 dark:border-indigo-900/60 dark:bg-indigo-950/20">
                  <p className="text-xs font-semibold text-indigo-800 dark:text-indigo-200">
                    Offline Campus & Smart Board Configuration
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium">Campus Classrooms / Halls</label>
                      <input
                        type="text"
                        value={instCampusRooms}
                        onChange={(e) => setInstCampusRooms(e.target.value)}
                        placeholder="e.g. Room 101–108, Lab A"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium">Campus Timings</label>
                      <input
                        type="text"
                        value={instCampusTimings}
                        onChange={(e) => setInstCampusTimings(e.target.value)}
                        placeholder="e.g. Mon–Sat 8:30 AM – 4:00 PM"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={instSmartBoardEnabled}
                      onChange={(e) => setInstSmartBoardEnabled(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600"
                    />
                    <span>Enable Smart Whiteboard for offline Smart Board / Projector teaching</span>
                  </label>
                </div>
              )}

              <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/20">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-emerald-950 dark:text-emerald-200">
                      Current Plan:{' '}
                      <span className="rounded bg-emerald-600 px-2 py-0.5 font-mono text-[11px] uppercase text-white">
                        {instPlan === 'enterprise'
                          ? 'Enterprise Campus'
                          : instPlan === 'academy'
                          ? 'Coaching Academy'
                          : 'Free Plan'}
                      </span>
                    </p>
                    <p className="mt-1 text-[11px] text-emerald-800 dark:text-emerald-300">
                      No payment gateway needed. Chat directly with the Founder on WhatsApp or Email to settle paid/custom plans personally — the Founder activates your plan directly from Founder Admin.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {(pricingConfig.plans.filter((p) => !isPlanFree(p)).length > 0
                    ? pricingConfig.plans.filter((p) => !isPlanFree(p))
                    : [
                        {
                          id: 'coaching-academy',
                          name: 'Coaching Academy',
                          note: 'For schools & coaching centers',
                          price: '$49 / mo',
                          originalPrice: '',
                          offerBadge: '',
                          offerActive: false,
                          isFree: false,
                          features: [],
                          cta: 'Get Plan on WhatsApp',
                          role: 'institute' as const,
                        },
                        {
                          id: 'institute-enterprise',
                          name: 'Institute Enterprise',
                          note: 'Custom multi-branch plan',
                          price: 'Custom',
                          originalPrice: '',
                          offerBadge: '',
                          offerActive: false,
                          isFree: false,
                          features: [],
                          cta: 'Discuss Custom Plan',
                          role: 'institute' as const,
                        },
                      ]
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setUpgradeModalPlan(p)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Upgrade to {p.name} ({p.price})
                    </button>
                  ))}
                  <a
                    href={buildWhatsAppUrl(
                      pricingConfig.whatsappPrimary || DEFAULT_WHATSAPP_PRIMARY,
                      buildPlanInquiryMessage({
                        planName: 'Paid / Custom Institute Plan',
                        planPrice: 'Custom',
                        name: user.name,
                        instituteName: instName || institute?.name || '',
                        phone: instPhone,
                        email: user.email,
                      })
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    WhatsApp {formatDisplayPhone(pricingConfig.whatsappPrimary || DEFAULT_WHATSAPP_PRIMARY)}
                  </a>
                  {(pricingConfig.whatsappSecondary || DEFAULT_WHATSAPP_SECONDARY) && (
                    <a
                      href={buildWhatsAppUrl(
                        pricingConfig.whatsappSecondary || DEFAULT_WHATSAPP_SECONDARY,
                        buildPlanInquiryMessage({
                          planName: 'Paid / Custom Institute Plan',
                          planPrice: 'Custom',
                          name: user.name,
                          instituteName: instName || institute?.name || '',
                          phone: instPhone,
                          email: user.email,
                        })
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      WhatsApp {formatDisplayPhone(pricingConfig.whatsappSecondary || DEFAULT_WHATSAPP_SECONDARY)}
                    </a>
                  )}
                  <a
                    href={buildEmailUrl(
                      pricingConfig.inquiryEmail || DEFAULT_INQUIRY_EMAIL,
                      `Plan Upgrade Request — ${instName || institute?.name || user.name}`,
                      buildPlanInquiryMessage({
                        planName: 'Paid / Custom Institute Plan',
                        planPrice: 'Custom',
                        name: user.name,
                        instituteName: instName || institute?.name || '',
                        phone: instPhone,
                        email: user.email,
                      })
                    )}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <Mail className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    Email Founder
                  </a>
                </div>

                {instPlan !== 'free' && (
                  <button
                    type="button"
                    onClick={async () => {
                      setError('');
                      try {
                        await apiFetch('/api/institute/details', {
                          method: 'PATCH',
                          body: JSON.stringify({ plan: 'free' }),
                        });
                        setNotice('Switched back to the Free plan.');
                        await loadOverview();
                      } catch (err: any) {
                        setError(err?.message || 'Could not switch to Free plan.');
                      }
                    }}
                    className="text-[11px] font-medium text-slate-600 underline hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  >
                    Switch back to Free Plan
                  </button>
                )}
              </div>

              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white dark:bg-blue-600"
              >
                Save Institute Profile
              </button>
            </form>
          )}

          {tab === 'academic_ai' && (
            <ClassroomBrainPanel
              user={user}
              classrooms={classrooms}
              mode="institute"
              onOpenClassroom={onOpenClassroom}
            />
          )}

          {tab === 'timetable' && (
            <SmartTimetablePanel
              role="institute"
              onJoinClassroom={(clsId) => {
                const found = classrooms.find((c) => c.id === clsId);
                if (found) onOpenClassroom(found);
              }}
            />
          )}

          {tab === 'fees' && <FeeManagementPanel role="institute" />}

          {tab === 'scholarships' && <InstituteScholarshipsPanel />}

          {tab === 'fee_admins' && <InstituteFeeAdminsPanel />}

          {tab === 'conduct' && <ConductGovernancePanel mode="institute" />}

          {tab === 'report_cards' && <ReportCardsCertificatesPanel role="institute" />}

          {tab === 'parent_alerts' && <ParentAlertsPanel role="institute" />}

          {tab === 'privacy' && (
            <div className="space-y-8">
              <PrivacyPolicyContent />
              <PrivacyAuditPanel user={user} />
            </div>
          )}
    </AdaptiveDashboardShell>

    <ConfirmModal
      open={Boolean(removeTarget)}
      title={`Remove ${removeTarget?.role === 'teacher' ? 'Teacher' : 'Student'}?`}
      message={`Removing "${removeTarget?.name}" from your institution will suspend their account and immediately mark their Official EDU by DeenJourney Photo ID Card as INVALID in public verification and tracking.`}
      confirmLabel="Remove & Invalidate ID Card"
      danger
      onConfirm={handleConfirmRemoveMember}
      onCancel={() => setRemoveTarget(null)}
    />

    <PlanContactModal
      open={Boolean(upgradeModalPlan)}
      plan={upgradeModalPlan}
      pricingConfig={pricingConfig}
      defaultName={user.name}
      defaultEmail={user.email}
      defaultPhone={instPhone}
      defaultInstituteName={instName || institute?.name || ''}
      onClose={() => setUpgradeModalPlan(null)}
    />

    {credentialPreview && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 sm:p-6">
        <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
          <div className="no-print flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <BadgeCheck className="h-4 w-4 text-emerald-600" />
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {credentialPreview.kind === 'certificate'
                  ? `Official Institution Certificate · ${credentialPreview.data.certNo}`
                  : `Official Institution ID Card · ${credentialPreview.data.cardNo}`}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrintCredential}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <Printer className="h-3.5 w-3.5" /> Print / Save PDF
              </button>
              <button
                type="button"
                onClick={() => setCredentialPreview(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div id="official-credential-print-sheet">
              {credentialPreview.kind === 'certificate' ? (
                <InstitutionCertificateDocument cert={credentialPreview.data} />
              ) : (
                <OfficialIdCardDocument card={credentialPreview.data} />
              )}
            </div>
          </div>
        </div>
      </div>
    )}
    </>
  );
};
