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
  Globe,
  GraduationCap,
  LogOut,
  MessageCircle,
  Moon,
  Plus,
  Receipt,
  Settings,
  Shield,
  ShieldAlert,
  Sun,
  UserCheck,
  UserCog,
  Users,
  Video,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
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
  HomeworkAssignment,
  Institute,
  LoginApprovalRequest,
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
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Add member form
  const [memberRole, setMemberRole] = useState<'teacher' | 'student'>('teacher');
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberPassword, setMemberPassword] = useState('');

  // Create classroom form
  const [clsTitle, setClsTitle] = useState('');
  const [clsSubject, setClsSubject] = useState('Mathematics');
  const [assignedTeacherId, setAssignedTeacherId] = useState('');

  // Settings form
  const [instName, setInstName] = useState('');
  const [instPhone, setInstPhone] = useState('');
  const [instAddress, setInstAddress] = useState('');
  const [instPlan, setInstPlan] = useState('free');

  const loadOverview = async () => {
    setError('');
    try {
      const [res, hwRes, appRes, offerRes] = await Promise.all([
        apiFetch<any>('/api/institute/overview'),
        apiFetch<{ homework: HomeworkAssignment[] }>('/api/homework').catch(() => ({ homework: [] })),
        apiFetch<{ requests: LoginApprovalRequest[] }>('/api/approvals').catch(() => ({ requests: [] })),
        apiFetch<{ offers: TeacherHiringOffer[] }>('/api/hiring/offers').catch(() => ({ offers: [] })),
      ]);
      setInstitute(res.institute);
      setTeachers(res.teachers || []);
      setStudents(res.students || []);
      setClassrooms(res.classrooms || []);
      setHomeworkTasks(hwRes.homework || []);
      setPendingApprovals(
        (appRes.requests || []).filter((r) => r.currentStage === 'institute')
      );
      setHiringOffers(offerRes.offers || []);
      if (res.institute) {
        setInstName(res.institute.name || '');
        setInstPhone(res.institute.phone || '');
        setInstAddress(res.institute.address || '');
        setInstPlan(res.institute.plan || 'free');
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load institute dashboard.');
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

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

  const handleCreateClassroom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clsTitle.trim()) return;
    setError('');
    try {
      await apiFetch('/api/classrooms', {
        method: 'POST',
        body: JSON.stringify({
          title: clsTitle.trim(),
          subject: clsSubject.trim() || 'General',
          assignedTeacherId: assignedTeacherId || undefined,
        }),
      });
      setClsTitle('');
      setNotice('Classroom created and assigned.');
      await loadOverview();
    } catch (err: any) {
      setError(err?.message || 'Could not create classroom.');
    }
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/institute/details', {
        method: 'PATCH',
        body: JSON.stringify({
          name: instName,
          phone: instPhone,
          address: instAddress,
          plan: instPlan,
        }),
      });
      setNotice('Institute details & subscription updated.');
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
            <AdminBillingCredentialsStudio mode="institute" />
          )}

          {tab === 'overview' && (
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
                className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-900"
              >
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
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-blue-600"
                >
                  Create & Assign
                </button>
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
                    {filteredClassrooms.map((cls) => (
                      <div
                        key={cls.id}
                        className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div>
                          <p className="font-mono text-xs text-slate-500">
                            Code: {cls.roomCode} · {cls.subject}
                          </p>
                          <h3 className="font-semibold">{cls.title}</h3>
                          <p className="text-xs text-slate-500">Teacher: {cls.hostName}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenClassroom(cls)}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white dark:bg-blue-600"
                        >
                          Open Studio
                        </button>
                      </div>
                    ))}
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
              <h2 className="text-base font-semibold">Institute Details & Subscription</h2>
              <div>
                <label className="block text-xs font-medium">Institute Name</label>
                <input
                  type="text"
                  value={instName}
                  onChange={(e) => setInstName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Phone</label>
                <input
                  type="text"
                  value={instPhone}
                  onChange={(e) => setInstPhone(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Address</label>
                <input
                  type="text"
                  value={instAddress}
                  onChange={(e) => setInstAddress(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Subscription Tier</label>
                <select
                  value={instPlan}
                  onChange={(e) => setInstPlan(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="free">Educator Free</option>
                  <option value="academy">Academy ($49/mo)</option>
                  <option value="enterprise">Enterprise Campus</option>
                </select>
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
  );
};
