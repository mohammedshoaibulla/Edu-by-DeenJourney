import React, { useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Brain,
  Briefcase,
  CalendarCheck,
  CalendarClock,
  Check,
  ClipboardList,
  CloudOff,
  Compass,
  Copy,
  ExternalLink,
  FileSignature,
  Film,
  FlaskConical,
  FolderOpen,
  Globe,
  HelpCircle,
  IdCard,
  LogOut,
  Mail,
  Megaphone,
  MessageCircle,
  Moon,
  PenTool,
  Play,
  Plus,
  Presentation,
  ScanLine,
  Sparkles,
  Sun,
  Trash2,
  Trophy,
  UserCheck,
  Video,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useEscapeKey } from '../lib/keyboardShortcuts';
import { getAccessToken, googleSignIn } from '../lib/firebase';
import { createGoogleMeetSpace } from '../lib/googleWorkspace';
import { AttendanceModule } from './AttendanceModule';
import { ConfirmModal } from './ConfirmModal';
import { HomeworkModule } from './HomeworkModule';
import { NotificationsBell } from './NotificationsBell';
import { ClassroomBrainPanel } from './edu/ClassroomBrainPanel';
import { AnonymousDoubtBox } from './edu/AnonymousDoubtBox';
import { WorksheetNotesExamsHub } from './edu/WorksheetNotesExamsHub';
import { LiveLearningArena } from './edu/LiveLearningArena';
import { ParentConnectMessages } from './edu/ParentConnectMessages';
import { OfflineClassroomManager } from './edu/OfflineClassroomManager';
import { PrivacyAuditPanel } from './edu/PrivacyAuditPanel';
import { PrivacyPolicyContent } from './edu/PrivacyPolicyView';
import { ClassroomResourcesPanel } from './edu/ClassroomResourcesPanel';
import { PptExplainerStudio } from './edu/PptExplainerStudio';
import { VirtualScienceLab } from './edu/VirtualScienceLab';
import { SmartTimetablePanel } from './edu/SmartTimetablePanel';
import { AnswerSheetGraderPanel } from './edu/AnswerSheetGraderPanel';
import { ReportCardsCertificatesPanel } from './edu/ReportCardsCertificatesPanel';
import { ParentAlertsPanel } from './edu/ParentAlertsPanel';
import { TeacherAnalyticsPanel } from './edu/TeacherAnalyticsPanel';
import { LoginApprovalsPanel } from './edu/LoginApprovalsPanel';
import { AccountApprovalLetterStudio } from './edu/AccountApprovalLetterStudio';
import { TeacherHiringPanel } from './edu/TeacherHiringPanel';
import { AdminBillingCredentialsStudio } from './edu/AdminBillingCredentialsStudio';
import { SelfDeactivateAccountCard } from './edu/SelfDeactivateAccountCard';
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
  AiAssistantOutput,
  AuthUser,
  BoardSurface,
  Classroom,
  HomeworkAssignment,
  LoginApprovalRequest,
  RecordingEntry,
  TeacherHiringOffer,
} from '../types';

interface TeacherDashboardProps {
  user: AuthUser;
  darkMode: boolean;
  onToggleDark: () => void;
  onOpenClassroom: (classroom: Classroom) => void;
  onExploreWebsite: (view?: string) => void;
  onLogout: () => void;
}

type TeacherTab =
  | 'classrooms'
  | 'resources'
  | 'approvals'
  | 'approval_letter'
  | 'id_card'
  | 'offers'
  | 'analytics'
  | 'timetable'
  | 'explain_ppt'
  | 'science_lab'
  | 'ai_brain'
  | 'homework'
  | 'sheet_grader'
  | 'worksheets_exams'
  | 'report_cards'
  | 'doubts'
  | 'arena'
  | 'attendance'
  | 'recordings'
  | 'ai_tools'
  | 'parent_connect'
  | 'parent_alerts'
  | 'announce'
  | 'offline_privacy';

export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({
  user,
  darkMode,
  onToggleDark,
  onOpenClassroom,
  onExploreWebsite,
  onLogout,
}) => {
  const [tab, setTab] = useState<TeacherTab>('classrooms');
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [recordings, setRecordings] = useState<RecordingEntry[]>([]);
  const [homeworkTasks, setHomeworkTasks] = useState<HomeworkAssignment[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<LoginApprovalRequest[]>([]);
  const [jobOffers, setJobOffers] = useState<TeacherHiringOffer[]>([]);
  const [pendingOffersCount, setPendingOffersCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [deleteClass, setDeleteClass] = useState<Classroom | null>(null);
  const [activeVideo, setActiveVideo] = useState<RecordingEntry | null>(null);

  // Create classroom modal
  const [showCreate, setShowCreate] = useState(false);

  useEscapeKey(showCreate, () => setShowCreate(false));
  useEscapeKey(Boolean(activeVideo), () => setActiveVideo(null));
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('Mathematics');
  const [classMode, setClassMode] = useState<'online' | 'offline'>('online');
  const [roomLocation, setRoomLocation] = useState('');
  const [batchTiming, setBatchTiming] = useState('');
  const [surface, setSurface] = useState<BoardSurface>('whiteboard');
  const [scheduleInput, setScheduleInput] = useState('');
  const [meetUri, setMeetUri] = useState('');
  const [meetSpaceName, setMeetSpaceName] = useState('');
  const [creatingMeet, setCreatingMeet] = useState(false);
  const [attachingMeetId, setAttachingMeetId] = useState<string | null>(null);
  const [copiedMeetId, setCopiedMeetId] = useState<string | null>(null);

  // AI Lesson & Quiz generator state
  const [aiSubject, setAiSubject] = useState('Mathematics');
  const [aiTopic, setAiTopic] = useState('');
  const [aiAction, setAiAction] = useState('lesson_plan');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiOutput, setAiOutput] = useState<AiAssistantOutput | null>(null);

  // Announcement state
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annClassId, setAnnClassId] = useState('');

  const loadData = async () => {
    try {
      const [clsRes, recRes, hwRes, appRes, offerRes] = await Promise.all([
        apiFetch<{ classrooms: Classroom[] }>('/api/classrooms'),
        apiFetch<{ recordings: RecordingEntry[] }>('/api/recordings'),
        apiFetch<{ homework: HomeworkAssignment[] }>('/api/homework').catch(() => ({ homework: [] })),
        apiFetch<{ requests: LoginApprovalRequest[] }>('/api/approvals').catch(() => ({ requests: [] })),
        apiFetch<{ offers: TeacherHiringOffer[] }>('/api/hiring/offers').catch(() => ({ offers: [] })),
      ]);
      setClassrooms(clsRes.classrooms || []);
      setRecordings(recRes.recordings || []);
      setHomeworkTasks(hwRes.homework || []);
      setPendingApprovals(
        (appRes.requests || []).filter((r) => r.currentStage === 'teacher')
      );
      const offersList = offerRes.offers || [];
      setJobOffers(offersList);
      setPendingOffersCount(
        offersList.filter((o) => o.status === 'pending_teacher').length
      );
    } catch (err: any) {
      setError(err?.message || 'Unable to load teacher data.');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleGenerateGoogleMeet = async () => {
    setCreatingMeet(true);
    setError('');
    try {
      let token = getAccessToken();
      if (!token) {
        const res = await googleSignIn();
        token = res.accessToken;
      }
      const space = await createGoogleMeetSpace(token);
      setMeetUri(space.meetingUri);
      setMeetSpaceName(space.name);
      setNotice('Live Google Meet link created and attached.');
    } catch (err: any) {
      setError(err?.message || 'Could not create Google Meet space.');
    } finally {
      setCreatingMeet(false);
    }
  };

  const handleAttachMeetToClass = async (cls: Classroom) => {
    setAttachingMeetId(cls.id);
    setError('');
    try {
      let token = getAccessToken();
      if (!token) {
        const res = await googleSignIn();
        token = res.accessToken;
      }
      const space = await createGoogleMeetSpace(token);
      await apiFetch(`/api/classrooms/${cls.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          meetUri: space.meetingUri,
          meetSpaceName: space.name,
        }),
      });
      await loadData();
      setNotice(`Live Google Meet attached to "${cls.title}".`);
    } catch (err: any) {
      setError(err?.message || 'Could not attach Google Meet link to classroom.');
    } finally {
      setAttachingMeetId(null);
    }
  };

  const handleCopyClassMeet = (clsId: string, url: string) => {
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedMeetId(clsId);
    setTimeout(() => setCopiedMeetId(null), 2000);
  };

  const handleCreateClassroom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (classMode === 'offline' && !roomLocation.trim()) {
      setError('Offline classes require a Physical Room / Hall number.');
      return;
    }
    setError('');
    try {
      const scheduledAt = scheduleInput ? new Date(scheduleInput).getTime() : null;
      const res = await apiFetch<{ classroom: Classroom }>('/api/classrooms', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          subject: subject.trim() || 'General',
          classMode,
          roomLocation: classMode === 'offline' ? roomLocation.trim() : '',
          batchTiming: batchTiming.trim(),
          smartBoardMode: true,
          defaultSurface: surface,
          scheduledAt,
          meetUri: classMode === 'online' ? meetUri : '',
          meetSpaceName: classMode === 'online' ? meetSpaceName : '',
          allowStudentDrawing: true,
        }),
      });
      setShowCreate(false);
      setTitle('');
      setRoomLocation('');
      setBatchTiming('');
      setMeetUri('');
      setMeetSpaceName('');
      setScheduleInput('');
      await loadData();
      if (!scheduledAt) {
        onOpenClassroom(res.classroom);
      } else {
        setNotice(
          classMode === 'offline'
            ? 'Offline campus classroom scheduled with Smart Board ready.'
            : 'Scheduled online classroom created.'
        );
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to create classroom.');
    }
  };

  const confirmDeleteClassroom = async () => {
    if (!deleteClass) return;
    try {
      await apiFetch(`/api/classrooms/${deleteClass.id}`, { method: 'DELETE' });
      setDeleteClass(null);
      setNotice('Classroom deleted.');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Delete failed.');
    }
  };

  const handleRunAiTool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiTopic.trim()) return;
    setAiLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ output: AiAssistantOutput }>('/api/ai/teach-assist', {
        method: 'POST',
        body: JSON.stringify({
          action: aiAction,
          subject: aiSubject,
          topic: aiTopic.trim(),
        }),
      });
      setAiOutput(res.output);
    } catch (err: any) {
      setError(err?.message || 'AI generation failed.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    setError('');
    try {
      const res = await apiFetch<{ notifiedCount: number }>('/api/announcements', {
        method: 'POST',
        body: JSON.stringify({
          title: annTitle.trim(),
          body: annBody.trim(),
          classroomId: annClassId || undefined,
        }),
      });
      setAnnTitle('');
      setAnnBody('');
      setNotice(`Announcement sent to ${res.notifiedCount} student(s).`);
    } catch (err: any) {
      setError(err?.message || 'Failed to send announcement.');
    }
  };

  const navItems: AdaptiveNavItem<TeacherTab>[] = [
    { id: 'classrooms', label: 'Classrooms & Schedule', shortLabel: 'Classes', icon: Video },
    { id: 'resources', label: 'Learning Resources', shortLabel: 'Resources', icon: FolderOpen },
    {
      id: 'approvals',
      label: 'Login Approvals (Stage 1)',
      shortLabel: 'Approvals',
      icon: UserCheck,
      badgeCount: pendingApprovals.length,
    },
    { id: 'approval_letter', label: 'Account Approval Request', shortLabel: 'Letter', icon: FileSignature },
    { id: 'id_card', label: 'My Teacher ID Card', shortLabel: 'ID Card', icon: IdCard },
    {
      id: 'offers',
      label: 'Job Offers & Salary',
      shortLabel: 'Offers',
      icon: Briefcase,
      badgeCount: pendingOffersCount,
    },
    { id: 'analytics', label: 'Student Analytics', shortLabel: 'Analytics', icon: BarChart3 },
    { id: 'timetable', label: 'Smart Timetable', shortLabel: 'Timetable', icon: CalendarClock },
    { id: 'explain_ppt', label: 'Explain PPT & PDF', shortLabel: 'PPT / PDF', icon: Presentation },
    { id: 'science_lab', label: 'Virtual Science Lab', shortLabel: 'Lab', icon: FlaskConical },
    { id: 'ai_brain', label: 'Classroom Brain AI', shortLabel: 'AI Brain', icon: Brain },
    { id: 'homework', label: 'Homework & Grading', shortLabel: 'Homework', icon: BookOpen },
    { id: 'sheet_grader', label: 'AI Sheet & OMR Grader', shortLabel: 'Grader', icon: ScanLine },
    { id: 'worksheets_exams', label: 'Worksheets, Notes & Exams', shortLabel: 'Exams', icon: ClipboardList },
    { id: 'report_cards', label: 'Report Cards & Certs', shortLabel: 'Reports', icon: Award },
    { id: 'doubts', label: 'Anonymous Doubt Box', shortLabel: 'Doubts', icon: HelpCircle },
    { id: 'arena', label: 'Live Learning Arena', shortLabel: 'Arena', icon: Trophy },
    { id: 'attendance', label: 'Attendance', shortLabel: 'Attend', icon: CalendarCheck },
    { id: 'recordings', label: 'Recordings Library', shortLabel: 'Videos', icon: Film },
    { id: 'ai_tools', label: 'AI Lesson & Quiz Studio', shortLabel: 'AI Studio', icon: Sparkles },
    { id: 'parent_alerts', label: 'Parent Alerts & Digest', shortLabel: 'Alerts', icon: MessageCircle },
    { id: 'parent_connect', label: 'Parent Connect', shortLabel: 'Connect', icon: Mail },
    { id: 'announce', label: 'Announcements', shortLabel: 'Announce', icon: Megaphone },
    { id: 'offline_privacy', label: 'Offline Mode & Privacy', shortLabel: 'Offline', icon: CloudOff },
  ];

  return (
    <>
      <AdaptiveDashboardShell
        portalSubtitle="Teacher Workspace"
        navItems={navItems}
        primaryPhoneTabIds={['classrooms', 'homework', 'offers', 'approvals']}
        activeTab={tab}
        onSelectTab={setTab}
        headerExtra={<NotificationsBell />}
        sidebarFooter={
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="truncate font-semibold">{user.name}</p>
              <StatusBadge
                status={user.status}
                accountRole="teacher"
                tooltipAlign="left"
                tooltip={
                  user.status === 'active'
                    ? 'Your Teacher account is approved by both your Institution and the Founder.'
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
            placeholder="Search your classrooms, room codes, homework, student approvals, or job offers..."
            items={([
              ...classrooms.map((cls): DashboardSearchItem => ({
                id: `cls_${cls.id}`,
                category: 'classroom',
                title: cls.title,
                subtitle: `${cls.subject}${cls.scheduledAt ? ` · Scheduled ${new Date(cls.scheduledAt).toLocaleDateString()}` : ''}`,
                badge: cls.roomCode,
                keywords: `${cls.roomCode} ${cls.subject} classroom whiteboard meet`,
                onSelect: () => {
                  setTab('classrooms');
                  onOpenClassroom(cls);
                },
              })),
              ...homeworkTasks.map((hw): DashboardSearchItem => ({
                id: `hw_${hw.id}`,
                category: 'task',
                title: hw.title,
                subtitle: `Homework · ${hw.classTitle || 'Classroom'} · Due ${new Date(hw.dueDate).toLocaleDateString()}`,
                badge: `${hw.submissionCount || 0} submitted`,
                keywords: `${hw.description} homework assignment task`,
                onSelect: () => setTab('homework'),
              })),
              ...pendingApprovals.map((req): DashboardSearchItem => ({
                id: `app_${req.id}`,
                category: 'task',
                title: `Approve Student: ${req.applicantName}`,
                subtitle: `Stage 1 Login Approval · ${req.trackingId || req.applicantEmail}`,
                badge: 'Needs Approval',
                keywords: `approval student stage 1 ${req.trackingId} ${req.applicantEmail}`,
                onSelect: () => setTab('approvals'),
              })),
              ...jobOffers
                .filter((o) => o.status === 'pending_teacher')
                .map((offer): DashboardSearchItem => ({
                  id: `ofr_${offer.id}`,
                  category: 'task',
                  title: `Job Offer: ${offer.roleTitle} at ${offer.instituteName}`,
                  subtitle: `Offer Code ${offer.offerCode} · Review & Accept Offer Letter`,
                  badge: 'Offer Waiting',
                  keywords: `offer letter hiring salary ${offer.offerCode} ${offer.instituteName}`,
                  onSelect: () => setTab('offers'),
                })),
            ])}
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

          {pendingOffersCount > 0 && tab !== 'offers' && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 no-print dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
              <div className="flex items-center gap-2.5">
                <Briefcase className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  <strong>You have {pendingOffersCount} hiring offer{pendingOffersCount > 1 ? 's' : ''}!</strong>{' '}
                  Review your Admin-approved Official Offer Letter and monthly salary details.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setTab('offers')}
                className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                View Offer Letter
              </button>
            </div>
          )}

          {tab === 'approvals' && (
            <LoginApprovalsPanel mode="teacher" currentUser={user} />
          )}

          {tab === 'approval_letter' && (
            <AccountApprovalLetterStudio
              initialName={user.name}
              initialEmail={user.email}
              initialInstituteId={user.instituteId}
            />
          )}

          {tab === 'offers' && (
            <TeacherHiringPanel mode="teacher" onOfferAccepted={loadData} />
          )}

          {tab === 'classrooms' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">Your Online Classrooms & Whiteboards</h2>
                  <p className="text-sm text-slate-500">
                    Start a live Google Meet online class or launch an interactive Smart Whiteboard session.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTab('analytics')}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <BarChart3 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    Student Analytics
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreate(true);
                      if (!meetUri) handleGenerateGoogleMeet();
                    }}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    <Video className="h-4 w-4" />
                    Start Online Class (Google Meet)
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCreate(true)}
                    className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-blue-600"
                  >
                    <Plus className="h-4 w-4" />
                    New Classroom
                  </button>
                </div>
              </div>

              {classrooms.length === 0 ? (
                <EmptyStateIllustration
                  variant="classrooms"
                  title="No active classrooms yet"
                  description="Launch your first digital classroom with a live Smart Whiteboard and optional Google Meet link so students can join right away."
                  steps={[
                    'Create a classroom and pick a subject',
                    'Share the 6-character code or Meet link',
                    'Teach live with the Smart Whiteboard',
                  ]}
                  actionLabel="Create First Classroom"
                  onAction={() => setShowCreate(true)}
                  secondaryActionLabel="Start Online Class (Google Meet)"
                  onSecondaryAction={() => {
                    setShowCreate(true);
                    if (!meetUri) handleGenerateGoogleMeet();
                  }}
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
                      description="Try searching by another classroom title, subject name, or 6-character room code."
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
                        className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                            <div className="flex items-center gap-2">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                                  isOffline
                                    ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                                    : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                }`}
                              >
                                {isOffline ? 'Offline Campus' : 'Online'}
                              </span>
                              <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                                ROOM: {cls.roomCode}
                              </span>
                            </div>
                            <span>{cls.subject}</span>
                          </div>
                          <h3 className="mt-1.5 text-base font-semibold">{cls.title}</h3>
                          {cls.scheduledAt && (
                            <p className="mt-1 text-xs text-slate-500">
                              Scheduled: {new Date(cls.scheduledAt).toLocaleString()}
                            </p>
                          )}
                          {isOffline ? (
                            <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-900 dark:border-indigo-900/60 dark:bg-indigo-950/30 dark:text-indigo-200">
                              <div className="font-semibold">
                                {cls.roomLocation || 'Physical Campus Classroom'}
                              </div>
                              {cls.batchTiming && (
                                <div className="mt-0.5 text-[11px] opacity-85">
                                  Batch Timing: {cls.batchTiming}
                                </div>
                              )}
                              <div className="mt-0.5 text-[11px] opacity-75">
                                Smart Board / Projector Whiteboard Ready
                              </div>
                            </div>
                          ) : (
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              {cls.meetUri ? (
                                <>
                                  <a
                                    href={cls.meetUri}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                                  >
                                    <Video className="h-3.5 w-3.5" />
                                    Join Google Meet
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => handleCopyClassMeet(cls.id, cls.meetUri!)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                                    title="Copy Google Meet Link"
                                  >
                                    {copiedMeetId === cls.id ? (
                                      <>
                                        <Check className="h-3.5 w-3.5 text-emerald-600" /> Copied
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3.5 w-3.5" /> Copy Meet Link
                                      </>
                                    )}
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleAttachMeetToClass(cls)}
                                  disabled={attachingMeetId === cls.id}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-60 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                                >
                                  <Video className="h-3.5 w-3.5" />
                                  {attachingMeetId === cls.id
                                    ? 'Creating Google Meet...'
                                    : 'Create Google Meet'}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                          <span className="text-xs text-slate-500">
                            {isOffline
                              ? 'Smart Board Mode'
                              : `${cls.activeCount || 0} active in Studio`}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setDeleteClass(cls)}
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-rose-200 hover:text-rose-600 dark:border-slate-700"
                              title="Delete classroom"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenClassroom(cls)}
                              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white ${
                                isOffline
                                  ? 'bg-indigo-600 hover:bg-indigo-700'
                                  : 'bg-slate-900 hover:bg-slate-800 dark:bg-blue-600'
                              }`}
                            >
                              <PenTool className="h-3.5 w-3.5" />
                              {isOffline ? 'Open Smart Board' : 'Open Smart Whiteboard'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                );
              })()}
            </div>
          )}

          {tab === 'analytics' && (
            <TeacherAnalyticsPanel
              classrooms={classrooms}
              darkMode={darkMode}
              onNavigateTab={(nextTab) => setTab(nextTab)}
            />
          )}

          {tab === 'homework' && (
            <HomeworkModule user={user} classrooms={classrooms} searchQuery={searchQuery} />
          )}
          {tab === 'attendance' && <AttendanceModule user={user} classrooms={classrooms} />}

          {tab === 'recordings' && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold">Recorded Whiteboard Sessions</h2>
              {recordings.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Start recording inside any Whiteboard Studio to archive sessions to Google Drive or EDU by DeenJourney Cloud.
                </p>
              ) : (
                <div className="grid gap-4 md:grid-cols-3">
                  {recordings.map((rec) => (
                    <div
                      key={rec.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                    >
                      {rec.thumbnailDataUrl && (
                        <img
                          src={rec.thumbnailDataUrl}
                          alt={rec.title}
                          className="mb-3 h-32 w-full rounded-lg border border-slate-100 object-cover"
                        />
                      )}
                      <h4 className="text-sm font-semibold">{rec.title}</h4>
                      <p className="mt-1 text-xs text-slate-500">
                        {rec.classTitle} · {Math.max(1, Math.round(rec.durationSeconds / 60))}m
                      </p>
                      <div className="mt-3 flex gap-2">
                        {rec.playbackUrl && (
                          <button
                            type="button"
                            onClick={() => setActiveVideo(rec)}
                            className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1 text-xs text-white dark:bg-blue-600"
                          >
                            <Play className="h-3 w-3" /> Watch
                          </button>
                        )}
                        {rec.webViewLink && (
                          <a
                            href={rec.webViewLink}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-3 py-1 text-xs dark:border-slate-700"
                          >
                            <ExternalLink className="h-3 w-3" /> Google Drive
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'ai_tools' && (
            <div className="grid gap-6 lg:grid-cols-12">
              <form
                onSubmit={handleRunAiTool}
                className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <h2 className="text-base font-semibold">AI Lesson, Quiz & Paper Generator</h2>
                <div>
                  <label className="block text-xs font-medium">Subject</label>
                  <select
                    value={aiSubject}
                    onChange={(e) => setAiSubject(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    {['Mathematics', 'Physics', 'Chemistry', 'Biology', 'Social Science', 'English', 'Hindi', 'Computer Science'].map(
                      (s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium">Material Type</label>
                  <select
                    value={aiAction}
                    onChange={(e) => setAiAction(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="lesson_plan">45-Minute Lesson Plan</option>
                    <option value="quiz">5-Question Short Quiz</option>
                    <option value="mcqs">Multiple-Choice Questions (MCQs)</option>
                    <option value="question_paper">20-Mark Question Paper</option>
                    <option value="notes">Student Study Notes</option>
                    <option value="examples">Real-Life Classroom Examples</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium">Chapter / Topic</label>
                  <textarea
                    rows={3}
                    required
                    value={aiTopic}
                    onChange={(e) => setAiTopic(e.target.value)}
                    placeholder="e.g. Pythagoras Theorem & Right-Angled Triangles for Grade 9"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <button
                  type="submit"
                  disabled={aiLoading}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  <Sparkles className="h-4 w-4" />
                  {aiLoading ? 'Generating with Gemini AI...' : 'Generate Classroom Material'}
                </button>
              </form>

              <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="text-sm font-semibold">Generated Output</h3>
                {!aiOutput ? (
                  <p className="mt-4 text-xs text-slate-500">
                    Choose a subject, material type, and topic on the left to generate classroom-ready plans, quizzes, or study notes.
                  </p>
                ) : (
                  <div className="mt-3 max-h-[540px] overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-4 text-sm leading-relaxed text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                    {aiOutput.content}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'announce' && (
            <form
              onSubmit={handleSendAnnouncement}
              className="max-w-xl space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
            >
              <h2 className="text-base font-semibold">Broadcast Student Announcement</h2>
              <div>
                <label className="block text-xs font-medium">Target Classroom</label>
                <select
                  value={annClassId}
                  onChange={(e) => setAnnClassId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="">All Students</option>
                  {classrooms.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium">Headline</label>
                <input
                  type="text"
                  required
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="e.g. Friday Math Quiz Reminder"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Message</label>
                <textarea
                  rows={4}
                  required
                  value={annBody}
                  onChange={(e) => setAnnBody(e.target.value)}
                  placeholder="Share class reminders, exam dates, or study links..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-medium text-white dark:bg-blue-600"
              >
                Send Notification
              </button>
            </form>
          )}

          {tab === 'explain_ppt' && <PptExplainerStudio userUid={user.id} />}

          {tab === 'timetable' && (
            <SmartTimetablePanel
              role="teacher"
              onJoinClassroom={(clsId) => {
                const found = classrooms.find((c) => c.id === clsId);
                if (found) onOpenClassroom(found);
              }}
            />
          )}

          {tab === 'science_lab' && <VirtualScienceLab />}

          {tab === 'sheet_grader' && <AnswerSheetGraderPanel />}

          {tab === 'report_cards' && <ReportCardsCertificatesPanel role="teacher" />}

          {tab === 'parent_alerts' && <ParentAlertsPanel role="teacher" />}

          {tab === 'ai_brain' && (
            <ClassroomBrainPanel
              user={user}
              classrooms={classrooms}
              mode="teacher"
              onOpenClassroom={onOpenClassroom}
            />
          )}

          {tab === 'worksheets_exams' && (
            <WorksheetNotesExamsHub user={user} classrooms={classrooms} defaultTab="worksheets" />
          )}

          {tab === 'doubts' && <AnonymousDoubtBox user={user} classrooms={classrooms} />}

          {tab === 'arena' && <LiveLearningArena user={user} classrooms={classrooms} />}

          {tab === 'parent_connect' && <ParentConnectMessages user={user} />}

          {tab === 'resources' && (
            <ClassroomResourcesPanel
              variant="library"
              classrooms={classrooms}
              canManage={true}
            />
          )}

          {tab === 'id_card' && (
            <div className="space-y-6">
              <AdminBillingCredentialsStudio mode="teacher" />
              <SelfDeactivateAccountCard role="teacher" onDeactivated={onLogout} />
            </div>
          )}

          {tab === 'offline_privacy' && (
            <div className="space-y-8">
              <PrivacyPolicyContent />
              <OfflineClassroomManager user={user} classrooms={classrooms} />
              <PrivacyAuditPanel user={user} />
              <SelfDeactivateAccountCard role="teacher" onDeactivated={onLogout} />
            </div>
          )}
      </AdaptiveDashboardShell>

      {/* Create Classroom Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Create / Schedule Classroom</h3>
              <button type="button" onClick={() => setShowCreate(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreateClassroom} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium">Class Mode *</label>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setClassMode('online')}
                    className={`rounded-lg border px-3 py-2 text-left transition ${
                      classMode === 'online'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-200'
                        : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-semibold">Online Class</div>
                    <div className="text-[10px] opacity-75">Google Meet + Live Whiteboard</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setClassMode('offline')}
                    className={`rounded-lg border px-3 py-2 text-left transition ${
                      classMode === 'offline'
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-900 dark:border-indigo-500 dark:bg-indigo-950/40 dark:text-indigo-200'
                        : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-semibold">Offline Campus Class</div>
                    <div className="text-[10px] opacity-75">Smart Board + Campus Tracking</div>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium">Class Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Grade 10 Algebra — Quadratic Equations"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium">Subject</label>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">Default Board</label>
                  <select
                    value={surface}
                    onChange={(e) => setSurface(e.target.value as BoardSurface)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="whiteboard">Whiteboard</option>
                    <option value="blackboard-green">Green Blackboard</option>
                    <option value="blackboard-slate">Slate Blackboard</option>
                    <option value="blueboard">Blueboard</option>
                    <option value="coordinate">Coordinate Plane</option>
                  </select>
                </div>
              </div>

              {classMode === 'offline' ? (
                <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 dark:border-indigo-900/60 dark:bg-indigo-950/20">
                  <div>
                    <label className="block text-xs font-medium text-indigo-900 dark:text-indigo-200">
                      Physical Room / Hall No. *
                    </label>
                    <input
                      type="text"
                      required
                      value={roomLocation}
                      onChange={(e) => setRoomLocation(e.target.value)}
                      placeholder="e.g. Room 204 · Smart Board Hall"
                      className="mt-1 w-full rounded-lg border border-indigo-300 bg-white px-3 py-2 text-sm dark:border-indigo-700 dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-indigo-900 dark:text-indigo-200">
                      Batch / Class Timing (Optional)
                    </label>
                    <input
                      type="text"
                      value={batchTiming}
                      onChange={(e) => setBatchTiming(e.target.value)}
                      placeholder="e.g. Mon–Sat 9:30 AM – 10:30 AM"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <p className="text-[11px] text-indigo-800 dark:text-indigo-300">
                    The Smart Whiteboard opens in Offline Smart Board Mode so you can explain directly on a classroom Smart Board or projector without needing Google Meet.
                  </p>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-medium">
                      Schedule Date & Time (Leave empty to start immediately)
                    </label>
                    <input
                      type="datetime-local"
                      value={scheduleInput}
                      onChange={(e) => setScheduleInput(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium">Google Meet Link (Optional)</label>
                    <div className="mt-1 flex gap-2">
                      <input
                        type="url"
                        value={meetUri}
                        onChange={(e) => setMeetUri(e.target.value)}
                        placeholder="https://meet.google.com/..."
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                      />
                      <button
                        type="button"
                        onClick={handleGenerateGoogleMeet}
                        disabled={creatingMeet}
                        className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700"
                      >
                        {creatingMeet ? 'Creating...' : 'Create Meet'}
                      </button>
                    </div>
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`rounded-lg px-4 py-2 text-sm font-medium text-white ${
                    classMode === 'offline'
                      ? 'bg-indigo-600 hover:bg-indigo-700'
                      : 'bg-slate-900 dark:bg-blue-600'
                  }`}
                >
                  {classMode === 'offline'
                    ? 'Launch Smart Board Class'
                    : scheduleInput
                    ? 'Schedule Class'
                    : 'Launch Classroom'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteClass)}
        title="Delete Classroom?"
        message={`This deletes "${deleteClass?.title}" along with its board pages and chat history.`}
        confirmLabel="Delete"
        danger
        onConfirm={confirmDeleteClassroom}
        onCancel={() => setDeleteClass(null)}
      />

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
