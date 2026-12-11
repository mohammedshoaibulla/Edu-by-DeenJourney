import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Bot,
  Brain,
  Calendar,
  CalendarCheck,
  CalendarClock,
  Check,
  CloudOff,
  Compass,
  Copy,
  ExternalLink,
  Film,
  Flag,
  FlaskConical,
  FolderOpen,
  Globe,
  GraduationCap,
  HelpCircle,
  IdCard,
  KeyRound,
  LogOut,
  Moon,
  PenTool,
  Play,
  Presentation,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Sun,
  Trophy,
  Video,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useEscapeKey } from '../lib/keyboardShortcuts';
import { BrandLogo } from './BrandLogo';
import { AttendanceModule } from './AttendanceModule';
import { HomeworkModule } from './HomeworkModule';
import { NotificationsBell } from './NotificationsBell';
import { PersonalTutorPanel } from './edu/PersonalTutorPanel';
import { ClassroomBrainPanel } from './edu/ClassroomBrainPanel';
import { AnonymousDoubtBox } from './edu/AnonymousDoubtBox';
import { WorksheetNotesExamsHub } from './edu/WorksheetNotesExamsHub';
import { LiveLearningArena } from './edu/LiveLearningArena';
import { OfflineClassroomManager } from './edu/OfflineClassroomManager';
import { PrivacyAuditPanel } from './edu/PrivacyAuditPanel';
import { PptExplainerStudio } from './edu/PptExplainerStudio';
import { VirtualScienceLab } from './edu/VirtualScienceLab';
import { SmartTimetablePanel } from './edu/SmartTimetablePanel';
import { ReportCardsCertificatesPanel } from './edu/ReportCardsCertificatesPanel';
import { FeeManagementPanel } from './edu/FeeManagementPanel';
import { ConductGovernancePanel } from './edu/ConductGovernancePanel';
import { PrivacyPolicyContent } from './edu/PrivacyPolicyView';
import { ClassroomResourcesPanel } from './edu/ClassroomResourcesPanel';
import { AdminBillingCredentialsStudio } from './edu/AdminBillingCredentialsStudio';
import { SelfDeactivateAccountCard } from './edu/SelfDeactivateAccountCard';
import { StudentScholarshipPanel } from './edu/StudentScholarshipPanel';
import { StudentAnalyticsPanel } from './edu/StudentAnalyticsPanel';
import {
  DashboardSearchBar,
  matchesSearchQuery,
  type DashboardSearchItem,
} from './edu/DashboardSearchBar';
import { EmptyStateIllustration } from './edu/EmptyStateIllustration';
import { AdaptiveDashboardShell, type AdaptiveNavItem } from './edu/AdaptiveDashboardShell';
import type { AuthUser, Classroom, HomeworkAssignment, RecordingEntry } from '../types';

interface StudentDashboardProps {
  user: AuthUser;
  darkMode: boolean;
  onToggleDark: () => void;
  onOpenClassroom: (classroom: Classroom) => void;
  onExploreWebsite: (view?: string) => void;
  onLogout: () => void;
}

type StudentTab =
  | 'classes'
  | 'analytics'
  | 'id_card'
  | 'resources'
  | 'timetable'
  | 'explain_ppt'
  | 'science_lab'
  | 'tutor'
  | 'progress'
  | 'report_cards'
  | 'doubts'
  | 'notes_exams'
  | 'arena'
  | 'homework'
  | 'attendance'
  | 'fees'
  | 'scholarships'
  | 'recordings'
  | 'conduct'
  | 'privacy_policy'
  | 'offline';

export const StudentDashboard: React.FC<StudentDashboardProps> = ({
  user,
  darkMode,
  onToggleDark,
  onOpenClassroom,
  onExploreWebsite,
  onLogout,
}) => {
  const [tab, setTab] = useState<StudentTab>('classes');
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [recordings, setRecordings] = useState<RecordingEntry[]>([]);
  const [homeworkTasks, setHomeworkTasks] = useState<HomeworkAssignment[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const [activeVideo, setActiveVideo] = useState<RecordingEntry | null>(null);

  useEscapeKey(Boolean(activeVideo), () => setActiveVideo(null));
  const [parentKey, setParentKey] = useState<string>(user.parentAccessKey || '');
  const [keyCopied, setKeyCopied] = useState(false);
  const [regeneratingKey, setRegeneratingKey] = useState(false);

  const loadData = async () => {
    try {
      const [clsRes, recRes, hwRes] = await Promise.all([
        apiFetch<{ classrooms: Classroom[] }>('/api/classrooms'),
        apiFetch<{ recordings: RecordingEntry[] }>('/api/recordings'),
        apiFetch<{ homework: HomeworkAssignment[] }>('/api/homework').catch(() => ({ homework: [] })),
      ]);
      setClassrooms(clsRes.classrooms || []);
      setRecordings(recRes.recordings || []);
      setHomeworkTasks(hwRes.homework || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load your classes.');
    }
  };

  useEffect(() => {
    loadData();
    if (!parentKey) {
      apiFetch<{ user: AuthUser }>('/api/auth/me')
        .then((res) => {
          if (res.user?.parentAccessKey) setParentKey(res.user.parentAccessKey);
        })
        .catch(() => {});
    }
  }, []);

  const handleCopyParentKey = () => {
    if (!parentKey) return;
    navigator.clipboard?.writeText(parentKey).catch(() => {});
    setKeyCopied(true);
    setTimeout(() => setKeyCopied(false), 2000);
  };

  const handleRegenerateParentKey = async () => {
    setRegeneratingKey(true);
    setError('');
    try {
      const res = await apiFetch<{ parentAccessKey: string }>(
        '/api/student/parent-key/regenerate',
        { method: 'POST' }
      );
      setParentKey(res.parentAccessKey);
    } catch (err: any) {
      setError(err?.message || 'Could not regenerate Parent Access Key.');
    } finally {
      setRegeneratingKey(false);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = roomCode.trim().toUpperCase();
    if (!cleaned) return;
    setJoining(true);
    setError('');
    try {
      const res = await apiFetch<{ classroom: Classroom }>(
        `/api/classrooms/by-code/${encodeURIComponent(cleaned)}`
      );
      setRoomCode('');
      await loadData();
      onOpenClassroom(res.classroom);
    } catch (err: any) {
      setError(err?.message || 'Room code not found.');
    } finally {
      setJoining(false);
    }
  };

  const navItems: AdaptiveNavItem<StudentTab>[] = [
    { id: 'classes', label: 'My Classrooms', shortLabel: 'Classes', icon: Video },
    { id: 'analytics', label: 'Analytics & Trends', shortLabel: 'Analytics', icon: BarChart3 },
    { id: 'id_card', label: 'My Student ID Card', shortLabel: 'ID Card', icon: IdCard },
    { id: 'resources', label: 'Learning Resources', shortLabel: 'Resources', icon: FolderOpen },
    { id: 'timetable', label: 'Smart Timetable', shortLabel: 'Schedule', icon: CalendarClock },
    { id: 'explain_ppt', label: 'Explain PPT & PDF', shortLabel: 'PPT / PDF', icon: Presentation },
    { id: 'science_lab', label: 'Virtual Science Lab', shortLabel: 'Lab', icon: FlaskConical },
    { id: 'tutor', label: 'Personal AI Tutor', shortLabel: 'AI Tutor', icon: Bot },
    { id: 'progress', label: 'My Understanding', shortLabel: 'Progress', icon: Brain },
    { id: 'report_cards', label: 'Report Card & Certs', shortLabel: 'Reports', icon: Award },
    { id: 'doubts', label: 'Anonymous Doubt Box', shortLabel: 'Doubts', icon: HelpCircle },
    { id: 'notes_exams', label: 'Notes & Exams', shortLabel: 'Exams', icon: GraduationCap },
    { id: 'arena', label: 'Live Learning Arena', shortLabel: 'Arena', icon: Trophy },
    { id: 'homework', label: 'Homework & Marks', shortLabel: 'Homework', icon: BookOpen },
    { id: 'attendance', label: 'My Attendance', shortLabel: 'Attend', icon: CalendarCheck },
    { id: 'fees', label: 'Fees & Receipts', shortLabel: 'Fees', icon: Receipt },
    { id: 'scholarships', label: 'Scholarships', shortLabel: 'Scholarships', icon: GraduationCap },
    { id: 'recordings', label: 'Recordings & Notes', shortLabel: 'Videos', icon: Film },
    { id: 'conduct', label: 'Report Conduct Issue', shortLabel: 'Report', icon: Flag },
    { id: 'privacy_policy', label: 'Privacy Policy', shortLabel: 'Privacy', icon: ShieldCheck },
    { id: 'offline', label: 'Offline & Audit', shortLabel: 'Offline', icon: CloudOff },
  ];

  return (
    <>
      <AdaptiveDashboardShell
        portalSubtitle="Student Portal"
        navItems={navItems}
        primaryPhoneTabIds={['classes', 'analytics', 'homework', 'tutor']}
        activeTab={tab}
        onSelectTab={setTab}
        headerExtra={<NotificationsBell />}
        sidebarFooter={
          <div>
            <p className="font-semibold">{user.name}</p>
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
            placeholder="Search your classrooms, subjects, teachers, or homework tasks..."
            items={[
              ...classrooms.map((cls): DashboardSearchItem => ({
                id: `cls_${cls.id}`,
                category: 'classroom',
                title: cls.title,
                subtitle: `${cls.subject} · Teacher: ${cls.hostName}`,
                badge: cls.roomCode,
                keywords: `${cls.roomCode} ${cls.subject} ${cls.hostName} classroom`,
                onSelect: () => {
                  setTab('classes');
                  onOpenClassroom(cls);
                },
              })),
              ...homeworkTasks.map((hw): DashboardSearchItem => ({
                id: `hw_${hw.id}`,
                category: 'task',
                title: hw.title,
                subtitle: `${hw.classTitle || 'Homework'} · Due ${new Date(hw.dueDate).toLocaleDateString()}`,
                badge: hw.mySubmission
                  ? hw.mySubmission.status === 'graded'
                    ? `Graded (${hw.mySubmission.marks}/${hw.maxMarks})`
                    : 'Submitted'
                  : 'Due Task',
                keywords: `${hw.description} ${hw.classTitle || ''} homework assignment`,
                onSelect: () => setTab('homework'),
              })),
            ]}
          />
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          {tab === 'classes' && (
            <div className="space-y-6">
              {/* Live Coursework & Score Analytics Overview */}
              <StudentAnalyticsPanel
                user={user}
                classrooms={classrooms}
                homeworkTasks={homeworkTasks}
                darkMode={darkMode}
                compact
                onNavigateTab={(nextTab) => setTab(nextTab)}
              />

              {/* Unique Parent Access Key Card */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-blue-200 bg-blue-50/60 p-4 dark:border-blue-900/50 dark:bg-blue-950/30">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
                    <KeyRound className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      Unique Parent Access Key
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      Share this key with your parent so they can sign in under Student Portal → Parent Login to view your attendance, homework, and marks report.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="rounded-lg border border-blue-200 bg-white px-3.5 py-2 font-mono text-sm font-bold tracking-wider text-blue-700 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-300">
                    {parentKey || 'Loading...'}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyParentKey}
                    disabled={!parentKey}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    {keyCopied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copy Key
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleRegenerateParentKey}
                    disabled={regeneratingKey}
                    title="Generate a new unique parent key (invalidates the old key)"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${regeneratingKey ? 'animate-spin' : ''}`} />
                    New Key
                  </button>
                </div>
              </div>

              <form
                onSubmit={handleJoinByCode}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex-1 min-w-52">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Join Class by Room Code (Online or Offline)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Enter the 6-character code shared by your teacher to access live classes, Smart Board notes, resources, and attendance.
                  </p>
                </div>
                <input
                  type="text"
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                  placeholder="e.g. A7K2M9"
                  maxLength={8}
                  className="w-36 rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase tracking-wider dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="submit"
                  disabled={joining}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Video className="h-4 w-4" />
                  {joining ? 'Joining...' : 'Join Class'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>

              {classrooms.length === 0 ? (
                <EmptyStateIllustration
                  variant="classrooms"
                  title="No active classrooms yet"
                  description="You have not enrolled in any online or offline classrooms yet. Enter your teacher's 6-character room code above to unlock lessons, Smart Board notes, and learning resources."
                  steps={[
                    'Ask your teacher for a 6-character room code',
                    'Enter the code above and click Join Class',
                    'Open Google Meet, Smart Board notes, or classroom resources anytime',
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
                      description="Try searching by subject, teacher name, or 6-character room code."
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
                              {cls.roomCode} · {cls.subject}
                            </p>
                          </div>
                          <h3 className="mt-1 text-base font-semibold">{cls.title}</h3>
                          <p className="mt-1 text-xs text-slate-500">Teacher: {cls.hostName}</p>
                          {isOffline && (cls.roomLocation || cls.batchTiming) && (
                            <p className="mt-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300">
                              {cls.roomLocation || 'Campus Classroom'}
                              {cls.batchTiming ? ` · ${cls.batchTiming}` : ''}
                            </p>
                          )}
                          {cls.scheduledAt && (
                            <p className="mt-1.5 inline-flex items-center gap-1 text-xs text-slate-500">
                              <Calendar className="h-3.5 w-3.5" />
                              Scheduled: {new Date(cls.scheduledAt).toLocaleString()}
                            </p>
                          )}
                        </div>
                        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                          {!isOffline && cls.meetUri && (
                            <a
                              href={cls.meetUri}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                            >
                              <Video className="h-3.5 w-3.5" />
                              Join Google Meet
                            </a>
                          )}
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
                            {isOffline ? 'View Smart Board Notes' : 'Open Live Whiteboard'}
                          </button>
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
            <StudentAnalyticsPanel
              user={user}
              classrooms={classrooms}
              homeworkTasks={homeworkTasks}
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
              <h2 className="text-lg font-semibold">Recorded Lessons & Revision Library</h2>
              {recordings.length === 0 ? (
                <EmptyStateIllustration
                  variant="records"
                  title="No recorded lessons yet"
                  description="Once your teachers publish recorded whiteboard sessions or revision replays, they will appear in your library here."
                  actionLabel="View My Classrooms"
                  onAction={() => setTab('classes')}
                />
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

          {tab === 'resources' && (
            <ClassroomResourcesPanel
              variant="library"
              classrooms={classrooms}
              canManage={false}
            />
          )}

          {tab === 'id_card' && (
            <div className="space-y-6">
              <AdminBillingCredentialsStudio mode="student" />
              <SelfDeactivateAccountCard role="student" onDeactivated={onLogout} />
            </div>
          )}

          {tab === 'explain_ppt' && <PptExplainerStudio userUid={user.id} />}

          {tab === 'timetable' && (
            <SmartTimetablePanel
              role="student"
              onJoinClassroom={(clsId) => {
                const found = classrooms.find((c) => c.id === clsId);
                if (found) onOpenClassroom(found);
              }}
            />
          )}

          {tab === 'science_lab' && <VirtualScienceLab />}

          {tab === 'report_cards' && (
            <ReportCardsCertificatesPanel role="student" currentStudentUid={user.id} />
          )}

          {tab === 'fees' && <FeeManagementPanel role="student" />}

          {tab === 'scholarships' && <StudentScholarshipPanel user={user} />}

          {tab === 'tutor' && <PersonalTutorPanel classrooms={classrooms} />}

          {tab === 'progress' && (
            <ClassroomBrainPanel user={user} classrooms={classrooms} mode="student" />
          )}

          {tab === 'doubts' && <AnonymousDoubtBox user={user} classrooms={classrooms} />}

          {tab === 'notes_exams' && (
            <WorksheetNotesExamsHub user={user} classrooms={classrooms} defaultTab="notes" />
          )}

          {tab === 'arena' && <LiveLearningArena user={user} classrooms={classrooms} />}

          {tab === 'conduct' && <ConductGovernancePanel mode="student" />}

          {tab === 'privacy_policy' && <PrivacyPolicyContent />}

          {tab === 'offline' && (
            <div className="space-y-8">
              <OfflineClassroomManager user={user} classrooms={classrooms} />
              <PrivacyAuditPanel user={user} />
              <SelfDeactivateAccountCard role="student" onDeactivated={onLogout} />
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
