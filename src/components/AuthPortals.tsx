import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  FileSignature,
  FileText,
  GraduationCap,
  IdCard,
  KeyRound,
  Lock,
  Printer,
  Receipt,
  Search,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch, fileToBase64, setSessionToken } from '../lib/api';
import { BrandLogo } from './BrandLogo';
import { AccountApprovalLetterStudio } from './edu/AccountApprovalLetterStudio';
import { ApprovalTrackerSection } from './edu/ApprovalTrackerSection';
import { PrivacyPolicyModal } from './edu/PrivacyPolicyView';
import { ViewTransition } from './edu/ViewTransition';
import type { AuthUser, LoginApprovalRequest, TeachingMode, UserRole } from '../types';

type PortalTab = 'founder' | 'institute' | 'teacher' | 'student';

interface AuthPortalsProps {
  initialPortal: UserRole;
  inviteToken?: string | null;
  onAuthenticated: (user: AuthUser) => void;
  onBackHome: () => void;
}

interface DirectoryInstitute {
  id: string;
  name: string;
  status?: 'approved' | 'pending' | string;
}

interface DirectoryTeacher {
  id: string;
  name: string;
  instituteId: string | null;
  instituteName: string;
}

const PORTAL_META: Record<
  PortalTab,
  {
    label: string;
    subtitle: string;
    canRegister: boolean;
    icon: React.FC<{ className?: string }>;
  }
> = {
  founder: {
    label: 'Founder',
    subtitle: 'Platform governance, login approvals, custom forms, and AI limits.',
    canRegister: false,
    icon: ShieldCheck,
  },
  institute: {
    label: 'Institute',
    subtitle: 'Manage teachers, student admissions, classrooms, and attendance reports.',
    canRegister: true,
    icon: Building2,
  },
  teacher: {
    label: 'Teacher',
    subtitle: 'Run live whiteboard classes, schedule Google Meet, assign homework, and grade work.',
    canRegister: true,
    icon: Users,
  },
  student: {
    label: 'Student',
    subtitle: 'Join classrooms, submit homework, or sign in as a Parent with a unique key to view reports.',
    canRegister: true,
    icon: GraduationCap,
  },
};

function buildTeacherRequestLetter(teacherName: string, teacherEmail: string, instName: string): string {
  const dateStr = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const displayTeacher = teacherName.trim() || '[Teacher Full Name]';
  const displayEmail = teacherEmail.trim() || '[teacher@institution.edu]';
  const displayInst = instName.trim() || '[Institution Name]';

  return `TEACHER REQUEST TO ADMIN — LOGIN APPROVAL LETTER
Date: ${dateStr}

To: The Founder / Platform Administrator, EDU by DeenJourney
From: ${displayTeacher} (${displayEmail})
Institution: ${displayInst}

Subject: Request for Teacher Account Login Verification and Approval

Respected Administrator,

I, ${displayTeacher}, am writing to formally request login approval for my Teacher account on EDU by DeenJourney representing ${displayInst}. I have attached a copy of my official Institution ID Card for identity verification.

Once approved, I will use this account to conduct classes, manage student academic records, and review Stage 1 student login verification requests in accordance with institutional guidelines.

Thank you for verifying my credentials and approving access.

Sincerely,
${displayTeacher}
${displayInst}
Email: ${displayEmail}`;
}

function StageRow({
  stepNumber,
  title,
  subtitle,
  status,
  approverName,
  approvedAt,
  notes,
}: {
  stepNumber: number;
  title: string;
  subtitle: string;
  status: 'waiting' | 'pending' | 'approved' | 'rejected' | 'not_required';
  approverName?: string;
  approvedAt?: number | null;
  notes?: string;
}) {
  if (status === 'not_required') return null;

  const statusConfig = {
    approved: {
      icon: CheckCircle2,
      iconClass: 'text-emerald-600 dark:text-emerald-400',
      label: 'Approved',
      labelClass: 'text-emerald-700 dark:text-emerald-300',
      borderClass: 'border-emerald-200/80 bg-emerald-50/50 dark:border-emerald-900/40 dark:bg-emerald-950/20',
    },
    pending: {
      icon: Clock,
      iconClass: 'text-amber-600 dark:text-amber-400',
      label: 'In Review',
      labelClass: 'text-amber-700 dark:text-amber-300',
      borderClass: 'border-amber-200/80 bg-amber-50/60 dark:border-amber-900/40 dark:bg-amber-950/20',
    },
    waiting: {
      icon: Clock,
      iconClass: 'text-slate-400 dark:text-slate-500',
      label: 'Queued',
      labelClass: 'text-slate-500 dark:text-slate-400',
      borderClass: 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-800/40',
    },
    rejected: {
      icon: XCircle,
      iconClass: 'text-red-600 dark:text-red-400',
      label: 'Rejected',
      labelClass: 'text-red-700 dark:text-red-300',
      borderClass: 'border-red-200 bg-red-50/60 dark:border-red-900/40 dark:bg-red-950/20',
    },
  }[status];

  const Icon = statusConfig.icon;

  return (
    <div className={`rounded-lg border p-3 ${statusConfig.borderClass}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-[11px] font-bold tabular-nums text-slate-700 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700">
            {stepNumber}
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-900 dark:text-white">{title}</p>
            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">{subtitle}</p>
            {approverName && (
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Reviewed by <span className="font-medium text-slate-700 dark:text-slate-200">{approverName}</span>
                {approvedAt ? ` · ${new Date(approvedAt).toLocaleString()}` : ''}
              </p>
            )}
            {notes && (
              <p className="mt-1 text-[11px] italic text-slate-600 dark:text-slate-300">Note: {notes}</p>
            )}
          </div>
        </div>
        <div className={`inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold ${statusConfig.labelClass}`}>
          <Icon className={`h-3.5 w-3.5 ${statusConfig.iconClass}`} />
          {statusConfig.label}
        </div>
      </div>
    </div>
  );
}

export const AuthPortals: React.FC<AuthPortalsProps> = ({
  initialPortal,
  inviteToken,
  onAuthenticated,
  onBackHome,
}) => {
  const toPortalTab = (role: UserRole): PortalTab =>
    role === 'parent' ? 'student' : role === 'fee_admin' ? 'institute' : role;
  const initialTab: PortalTab = toPortalTab(initialPortal);
  const [portal, setPortal] = useState<PortalTab>(initialTab);
  const [mode, setMode] = useState<'login' | 'register' | 'parent'>(
    initialPortal === 'parent' ? 'parent' : 'login'
  );
  const [instituteLoginAs, setInstituteLoginAs] = useState<'institute' | 'fee_admin'>(
    initialPortal === 'fee_admin' ? 'fee_admin' : 'institute'
  );
  const [acceptedPrivacyPolicy, setAcceptedPrivacyPolicy] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [parentKey, setParentKey] = useState('');
  const [instituteName, setInstituteName] = useState('');
  const [teachingMode, setTeachingMode] = useState<TeachingMode>('both');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [campusRooms, setCampusRooms] = useState('');
  const [campusTimings, setCampusTimings] = useState('');
  const [smartBoardEnabled, setSmartBoardEnabled] = useState(true);

  // Multi-stage approval registration fields
  const [directoryInstitutes, setDirectoryInstitutes] = useState<DirectoryInstitute[]>([]);
  const [directoryTeachers, setDirectoryTeachers] = useState<DirectoryTeacher[]>([]);
  const [selectedInstituteId, setSelectedInstituteId] = useState('');
  const [customInstituteName, setCustomInstituteName] = useState('');
  const [selectedTeacherUid, setSelectedTeacherUid] = useState('');
  const [customTeacherName, setCustomTeacherName] = useState('');

  const [idCardFileName, setIdCardFileName] = useState('');
  const [idCardDataBase64, setIdCardDataBase64] = useState('');
  const [idCardIsImage, setIdCardIsImage] = useState(false);

  const [teacherApprovalLetter, setTeacherApprovalLetter] = useState('');
  const [letterFileName, setLetterFileName] = useState('');
  const [letterDataBase64, setLetterDataBase64] = useState('');

  const [pendingStatus, setPendingStatus] = useState<{
    message: string;
    approval: LoginApprovalRequest | null;
  } | null>(null);
  const [showFormalDocModal, setShowFormalDocModal] = useState(false);
  const [showTrackerPanel, setShowTrackerPanel] = useState(false);
  const [copiedTrackingId, setCopiedTrackingId] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [founderClaimed, setFounderClaimed] = useState<boolean>(true);
  const [founderEmailHint, setFounderEmailHint] = useState<string>('');

  const [inviteInfo, setInviteInfo] = useState<{
    name: string;
    email: string;
    role: UserRole;
  } | null>(null);
  const [inviteLoading, setInviteLoading] = useState(Boolean(inviteToken));

  useEffect(() => {
    const nextTab: PortalTab = toPortalTab(initialPortal);
    setPortal(nextTab);
    setMode(initialPortal === 'parent' ? 'parent' : 'login');
    setInstituteLoginAs(initialPortal === 'fee_admin' ? 'fee_admin' : 'institute');
    setEmail('');
    setPassword('');
    setError('');
    setPendingStatus(null);
  }, [initialPortal]);

  useEffect(() => {
    if (portal === 'founder') {
      apiFetch<{ claimed: boolean; founderEmail?: string }>('/api/auth/founder-status')
        .then((res) => {
          setFounderClaimed(Boolean(res.claimed));
          if (res.founderEmail) {
            setFounderEmailHint(res.founderEmail);
            if (!res.claimed) setEmail(res.founderEmail);
          }
        })
        .catch(() => {});
    }
  }, [portal]);

  useEffect(() => {
    if (mode === 'register' && (portal === 'student' || portal === 'teacher')) {
      apiFetch<{ institutes: DirectoryInstitute[]; teachers: DirectoryTeacher[] }>(
        '/api/auth/approval-directory'
      )
        .then((res) => {
          setDirectoryInstitutes(res.institutes || []);
          setDirectoryTeachers(res.teachers || []);
        })
        .catch(() => {});
    }
  }, [mode, portal]);

  useEffect(() => {
    if (!inviteToken) return;
    setInviteLoading(true);
    apiFetch<{ invite: { name: string; email: string; role: UserRole } }>(
      `/api/auth/invite/${encodeURIComponent(inviteToken)}`
    )
      .then((res) => setInviteInfo(res.invite))
      .catch((err) => setError(err?.message || 'Invitation link is invalid or expired.'))
      .finally(() => setInviteLoading(false));
  }, [inviteToken]);

  const handleIdCardChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('Institution ID Card file must be 10 MB or smaller.');
      return;
    }
    setError('');
    try {
      const b64 = await fileToBase64(file);
      setIdCardFileName(file.name);
      setIdCardDataBase64(b64);
      setIdCardIsImage(file.type.startsWith('image/'));
    } catch {
      setError('Could not read the selected Institution ID Card file.');
    }
  };

  const handleLetterFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('Approval letter document must be 10 MB or smaller.');
      return;
    }
    setError('');
    try {
      const b64 = await fileToBase64(file);
      setLetterFileName(file.name);
      setLetterDataBase64(b64);
    } catch {
      setError('Could not read the selected approval letter file.');
    }
  };

  const handleGenerateTeacherLetter = () => {
    const chosenInst =
      directoryInstitutes.find((i) => i.id === selectedInstituteId)?.name ||
      customInstituteName ||
      instituteName;
    setTeacherApprovalLetter(buildTeacherRequestLetter(name, email, chosenInst));
  };

  const handleAcceptInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteToken) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/accept-invite', {
        method: 'POST',
        body: JSON.stringify({ inviteToken, password }),
      });
      setSessionToken(res.token);
      onAuthenticated(res.user);
    } catch (err: any) {
      setError(err?.message || 'Could not activate account.');
    } finally {
      setLoading(false);
    }
  };

  const handleParentLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = parentKey.trim().toUpperCase();
    if (!cleaned) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/parent-login', {
        method: 'POST',
        body: JSON.stringify({ parentKey: cleaned }),
      });
      setSessionToken(res.token);
      onAuthenticated(res.user);
    } catch (err: any) {
      setError(err?.message || 'Invalid Parent Access Key.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setPendingStatus(null);
    try {
      if (mode === 'register' && portal !== 'founder') {
        if (!acceptedPrivacyPolicy) {
          setError(
            'You must read and accept the EDU by DeenJourney Privacy Policy & Governance Terms before registering.'
          );
          setLoading(false);
          return;
        }
        if (!idCardDataBase64 || !idCardFileName) {
          setError('Please upload your Institution ID Card to submit for login approval.');
          setLoading(false);
          return;
        }
        if (portal === 'teacher' && teacherApprovalLetter.trim().length < 20 && !letterDataBase64) {
          setError(
            'Please click "Generate Approval Letter" or upload your Teacher Request to Admin Approval Letter.'
          );
          setLoading(false);
          return;
        }

        if (portal === 'institute' && teachingMode !== 'online') {
          if (!address.trim() || !phone.trim()) {
            setError(
              'Offline and Hybrid institutions must provide both a Physical Campus Address and Campus Contact Phone.'
            );
            setLoading(false);
            return;
          }
        }

        const chosenInst = directoryInstitutes.find((i) => i.id === selectedInstituteId);
        const chosenTeacher = directoryTeachers.find((t) => t.id === selectedTeacherUid);

        const res = await apiFetch<{
          token?: string;
          user?: AuthUser;
          pendingApproval?: boolean;
          message?: string;
          approval?: LoginApprovalRequest;
        }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim(),
            password,
            role: portal,
            acceptedPrivacyPolicy: true,
            instituteName: instituteName.trim(),
            teachingMode: portal === 'institute' ? teachingMode : undefined,
            phone: phone.trim(),
            address: address.trim(),
            campusRooms: portal === 'institute' ? campusRooms.trim() : '',
            campusTimings: portal === 'institute' ? campusTimings.trim() : '',
            smartBoardEnabled: portal === 'institute' ? smartBoardEnabled : true,
            requestedInstituteId: selectedInstituteId || null,
            requestedInstituteName: chosenInst?.name || customInstituteName.trim() || instituteName.trim(),
            requestedTeacherUid: selectedTeacherUid || null,
            requestedTeacherName: chosenTeacher?.name || customTeacherName.trim(),
            idCardFileName,
            idCardDataBase64,
            approvalLetterFileName: letterFileName,
            approvalLetterDataBase64: letterDataBase64,
            teacherApprovalLetter: teacherApprovalLetter.trim(),
          }),
        });

        if (res.pendingApproval) {
          setPendingStatus({
            message: res.message || 'Your registration was saved and submitted for approval.',
            approval: res.approval || null,
          });
          setPassword('');
        } else if (res.token && res.user) {
          setSessionToken(res.token);
          onAuthenticated(res.user);
        }
      } else if (portal === 'founder' && !founderClaimed) {
        const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/founder-setup', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim() || 'Mohammed Suhaib Ulla',
            email: (email || founderEmailHint).trim(),
            password,
          }),
        });
        setFounderClaimed(true);
        setSessionToken(res.token);
        onAuthenticated(res.user);
      } else {
        const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            email: email.trim(),
            password,
            portalRole: portal === 'institute' ? instituteLoginAs : portal,
          }),
        });
        setSessionToken(res.token);
        onAuthenticated(res.user);
      }
    } catch (err: any) {
      if (err?.data?.needsFounderSetup) {
        setFounderClaimed(false);
        setError(err.message);
      } else if (err?.data?.pendingApproval) {
        setPendingStatus({
          message: err.message,
          approval: err.data.approval || null,
        });
      } else {
        setError(err?.message || 'Authentication failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  if (inviteToken) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={onBackHome}
            className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to EDU by DeenJourney
          </button>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
            Account Activation
          </p>
          {inviteLoading ? (
            <p className="mt-4 text-sm text-slate-500">Verifying invitation link...</p>
          ) : !inviteInfo ? (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {error || 'Invitation link is invalid or already used.'}
            </div>
          ) : (
            <form onSubmit={handleAcceptInvite} className="mt-4 space-y-4">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                  Welcome, {inviteInfo.name}
                </h1>
                <p className="mt-1 text-xs text-slate-500">
                  Your {inviteInfo.role} account ({inviteInfo.email}) has been approved. Set a
                  password to continue.
                </p>
              </div>
              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {error}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Password (min 6 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600"
              >
                {loading ? 'Activating...' : 'Activate Account'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const meta = PORTAL_META[portal];
  const filteredTeachers = selectedInstituteId
    ? directoryTeachers.filter(
        (t) => t.instituteId === selectedInstituteId || !t.instituteId
      )
    : directoryTeachers;

  return (
    <div className="min-h-screen bg-slate-50 px-3.5 py-4 text-slate-900 sm:px-4 sm:py-10 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-xl">
        <div className="mb-4 flex items-center justify-between sm:mb-6">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 -ml-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Home
          </button>
          <BrandLogo size="sm" />
        </div>

        {/* Public Role Portal Switcher (Founder login is accessible exclusively from the side menu drawer) */}
        {portal !== 'founder' && (
          <div className="keep-grid-cols grid grid-cols-3 gap-2">
            {(['institute', 'teacher', 'student'] as PortalTab[]).map((roleKey) => {
              const Icon = PORTAL_META[roleKey].icon;
              const active = !showTrackerPanel && portal === roleKey;
              return (
                <button
                  key={roleKey}
                  type="button"
                  onClick={() => {
                    setShowTrackerPanel(false);
                    setPortal(roleKey);
                    setMode('login');
                    setEmail('');
                    setPassword('');
                    setError('');
                    setPendingStatus(null);
                  }}
                  className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-semibold transition active:scale-[0.98] ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-blue-600 dark:bg-blue-600'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span className="truncate">{PORTAL_META[roleKey].label}</span>
                </button>
              );
            })}
          </div>
        )}

        {portal !== 'founder' && (
          <div className="mt-2.5 flex justify-end">
            <button
              type="button"
              onClick={() => setShowTrackerPanel((v) => !v)}
              className={`inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition whitespace-nowrap sm:w-auto ${
                showTrackerPanel
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Search className="h-3.5 w-3.5" />
              {showTrackerPanel ? 'Back to Portal Login' : 'Track Approval by Tracking ID'}
            </button>
          </div>
        )}

        <ViewTransition
          transitionKey={`${portal}:${mode}:${showTrackerPanel ? 'tracker' : 'form'}`}
          variant="slide-x"
        >
        {showTrackerPanel ? (
          <div className="mt-4">
            <ApprovalTrackerSection
              compact
              initialTrackingId={pendingStatus?.approval?.trackingId || ''}
              onOpenRolePortal={(role) => {
                const nextTab: PortalTab = toPortalTab(role);
                setPortal(nextTab);
                setMode(role === 'parent' ? 'parent' : 'login');
                setInstituteLoginAs(role === 'fee_admin' ? 'fee_admin' : 'institute');
                setShowTrackerPanel(false);
              }}
            />
          </div>
        ) : (
        /* Portal Card */
        <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
          <h1 className="font-display text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
            {portal === 'student' && mode === 'parent' ? 'Parent Login' : `${meta.label} Portal`}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {portal === 'student' && mode === 'parent'
              ? 'Enter your child’s unique Parent Access Key to view their live attendance, homework progress, marks, and teacher feedback.'
              : meta.subtitle}
          </p>

          {error && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Approval Status Tracker (after registration or when login is blocked pending approval) */}
          {pendingStatus && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-800/50">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-400">
                    {pendingStatus.approval?.currentStage === 'rejected'
                      ? 'Login Approval Rejected'
                      : 'Login Approval Status Tracker'}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                    {pendingStatus.message}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingStatus(null)}
                  className="rounded-md p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700"
                  title="Dismiss"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {pendingStatus.approval?.trackingId && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-white px-3 py-2.5 dark:border-blue-900/50 dark:bg-slate-900">
                  <div>
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Your Approval Tracking ID (save this to track your progress anytime)
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-bold tracking-wider tabular-nums text-blue-700 dark:text-blue-400">
                      {pendingStatus.approval.trackingId}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard
                          ?.writeText(pendingStatus.approval!.trackingId)
                          .catch(() => {});
                        setCopiedTrackingId(true);
                        setTimeout(() => setCopiedTrackingId(false), 1800);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      {copiedTrackingId ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-600" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" /> Copy ID
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowTrackerPanel(true)}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
                    >
                      <Search className="h-3 w-3" /> Track Live
                    </button>
                  </div>
                </div>
              )}

              {pendingStatus.approval && (
                <div className="mt-3 space-y-2">
                  {pendingStatus.approval.role === 'student' ? (
                    <>
                      <StageRow
                        stepNumber={1}
                        title="Stage 1 — Teacher Approval & Approval Letter"
                        subtitle="Teacher verifies student data in SQLite and generates the Teacher Request to Admin Approval Letter."
                        status={pendingStatus.approval.teacherStatus}
                        approverName={pendingStatus.approval.teacherApprovedName}
                        approvedAt={pendingStatus.approval.teacherApprovedAt}
                        notes={pendingStatus.approval.teacherNotes}
                      />
                      <StageRow
                        stepNumber={2}
                        title="Stage 2 — Institution Verification"
                        subtitle="Institution Admin reviews the Teacher Approval Letter and Institution ID Card."
                        status={pendingStatus.approval.instituteStatus}
                        approverName={pendingStatus.approval.instituteApprovedName}
                        approvedAt={pendingStatus.approval.instituteApprovedAt}
                        notes={pendingStatus.approval.instituteNotes}
                      />
                      <StageRow
                        stepNumber={3}
                        title="Stage 3 — Founder Final ID Card Approval"
                        subtitle="Founder verifies the Institution ID Card and approves student login access."
                        status={pendingStatus.approval.founderStatus}
                        approverName={pendingStatus.approval.founderApprovedName}
                        approvedAt={pendingStatus.approval.founderApprovedAt}
                        notes={pendingStatus.approval.founderNotes}
                      />
                    </>
                  ) : pendingStatus.approval.role === 'teacher' ? (
                    <>
                      <StageRow
                        stepNumber={1}
                        title="Stage 1 — Institution Verification"
                        subtitle="Your Institution Admin verifies your Institution ID Card and Teacher Request to Admin Approval Letter."
                        status={pendingStatus.approval.instituteStatus}
                        approverName={pendingStatus.approval.instituteApprovedName}
                        approvedAt={pendingStatus.approval.instituteApprovedAt}
                        notes={pendingStatus.approval.instituteNotes}
                      />
                      <StageRow
                        stepNumber={2}
                        title="Stage 2 — Founder / Admin Final Approval"
                        subtitle="Founder verifies your Institution-approved ID Card and Approval Letter to activate your Teacher login."
                        status={pendingStatus.approval.founderStatus}
                        approverName={pendingStatus.approval.founderApprovedName}
                        approvedAt={pendingStatus.approval.founderApprovedAt}
                        notes={pendingStatus.approval.founderNotes}
                      />
                    </>
                  ) : (
                    <StageRow
                      stepNumber={1}
                      title="Founder Document & ID Card Approval"
                      subtitle="Founder verifies your Institution registration and Institution ID Card."
                      status={pendingStatus.approval.founderStatus}
                      approverName={pendingStatus.approval.founderApprovedName}
                      approvedAt={pendingStatus.approval.founderApprovedAt}
                      notes={pendingStatus.approval.founderNotes}
                    />
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      Documents on file:{' '}
                      <strong className="text-slate-700 dark:text-slate-200">
                        {pendingStatus.approval.idCardName || 'Institution ID Card'}
                      </strong>
                      {pendingStatus.approval.teacherApprovalLetter ||
                      pendingStatus.approval.hasApprovalLetterFile
                        ? ' · Teacher Approval Letter'
                        : ''}
                    </span>
                    <div className="flex items-center gap-3">
                      {pendingStatus.approval.role === 'teacher' && (
                        <button
                          type="button"
                          onClick={() => setShowFormalDocModal(true)}
                          className="inline-flex items-center gap-1 font-semibold text-slate-800 hover:underline dark:text-slate-200"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Print Formal Request
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setMode('login');
                          setPendingStatus(null);
                        }}
                        className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
                      >
                        Check Login Again
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          <>
            {meta.canRegister && (
              <div className="mt-5 flex flex-wrap gap-1.5 rounded-lg bg-slate-100 p-1 text-xs dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                  }}
                  className={`flex-1 rounded-md px-3 py-1.5 font-semibold transition ${
                    mode === 'login'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError('');
                    setPendingStatus(null);
                  }}
                  className={`flex-1 rounded-md px-3 py-1.5 font-semibold transition ${
                    mode === 'register'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Register
                </button>
                {portal === 'student' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('parent');
                      setError('');
                      setPendingStatus(null);
                    }}
                    className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md px-3 py-1.5 font-semibold transition ${
                      mode === 'parent'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-slate-700'
                    }`}
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Parent Login
                  </button>
                )}
              </div>
            )}

            {/* Parent Login Mode inside Student Portal */}
            {portal === 'student' && mode === 'parent' ? (
              <form onSubmit={handleParentLogin} className="mt-5 space-y-4">
                <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-200">
                  Each student receives a unique Parent Access Key (for example{' '}
                  <span className="font-mono font-semibold">PRT-7K9M-2X4P</span>) visible on
                  their Student Dashboard and Institute roster.
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Unique Parent Access Key
                  </label>
                  <input
                    type="text"
                    required
                    value={parentKey}
                    onChange={(e) => setParentKey(e.target.value.toUpperCase())}
                    placeholder="PRT-XXXX-XXXX"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm uppercase tracking-wider dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
                >
                  <KeyRound className="h-4 w-4" />
                  {loading ? 'Verifying Key...' : 'View Student Report'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                {/* Institute Admin vs Fee-Collector Sub-Admin Selector */}
                {portal === 'institute' && mode === 'login' && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/50">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Institute Sign-In Type
                    </p>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setInstituteLoginAs('institute')}
                        className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                          instituteLoginAs === 'institute'
                            ? 'border-slate-900 bg-slate-900 text-white dark:border-blue-600 dark:bg-blue-600'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        <Building2 className="h-3.5 w-3.5" />
                        Institute Admin
                      </button>
                      <button
                        type="button"
                        onClick={() => setInstituteLoginAs('fee_admin')}
                        className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                          instituteLoginAs === 'fee_admin'
                            ? 'border-emerald-700 bg-emerald-700 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        <Receipt className="h-3.5 w-3.5" />
                        Fee Admin (Fees Only)
                      </button>
                    </div>
                    {instituteLoginAs === 'fee_admin' && (
                      <p className="mt-2 text-[11px] text-emerald-700 dark:text-emerald-300">
                        Fee Admins are created by an approved Institute (up to 5 per institute) and can only collect student fees and issue receipts.
                      </p>
                    )}
                  </div>
                )}

                {/* Strict Admin Approval Requirement Banner on Login */}
                {mode === 'login' && portal !== 'founder' && (
                  <div className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-200">
                    <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                    <span>
                      Verified login &amp; Admin/Founder approval are strictly required before any Institution, Teacher, or Student can enter dashboards or classrooms.
                    </span>
                  </div>
                )}

                {/* Verification Workflow Notice on Registration */}
                {mode === 'register' && portal !== 'founder' && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {portal === 'student'
                        ? '3-Stage Student Login Verification'
                        : portal === 'teacher'
                        ? '2-Stage Teacher Login Verification'
                        : `${meta.label} Login Requires Founder Approval`}
                    </p>
                    {portal === 'student' ? (
                      <p className="mt-1">
                        1) Teacher approves &amp; generates your Admin Approval Letter (saved in SQL)
                        &rarr; 2) Institution Admin verifies &rarr; 3) Founder approves login using
                        your Institution ID Card.
                      </p>
                    ) : portal === 'teacher' ? (
                      <p className="mt-1">
                        1) Your Institution Admin approves your Teacher request &rarr; 2) The
                        Founder verifies your Institution is approved and grants final login
                        activation.
                      </p>
                    ) : (
                      <p className="mt-1">
                        Upload your Institution ID Card. Your Institution portal login activates
                        immediately once approved by the Founder.
                      </p>
                    )}
                  </div>
                )}

                {mode === 'register' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your full name"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                )}

                {mode === 'register' && portal === 'institute' && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Institute Name
                      </label>
                      <input
                        type="text"
                        required
                        value={instituteName}
                        onChange={(e) => setInstituteName(e.target.value)}
                        placeholder="School, coaching center, or academy name"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Teaching Mode *
                      </label>
                      <div className="mt-1 grid grid-cols-3 gap-2">
                        {(
                          [
                            { id: 'online', label: 'Online Only', hint: 'Meet + Live Board' },
                            { id: 'offline', label: 'Offline Campus', hint: 'Smart Board + Tracking' },
                            { id: 'both', label: 'Both (Hybrid)', hint: 'Online & Campus' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setTeachingMode(opt.id)}
                            className={`rounded-lg border px-2.5 py-2 text-left transition ${
                              teachingMode === opt.id
                                ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-200'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            <div className="text-xs font-semibold">{opt.label}</div>
                            <div className="text-[10px] opacity-75">{opt.hint}</div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          {teachingMode === 'online' ? 'Contact Phone (Optional)' : 'Campus Phone *'}
                        </label>
                        <input
                          type="tel"
                          required={teachingMode !== 'online'}
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder={teachingMode === 'online' ? '+91 ...' : 'Required for campus'}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          {teachingMode === 'online' ? 'City / Timezone (Optional)' : 'Physical Campus Address *'}
                        </label>
                        <input
                          type="text"
                          required={teachingMode !== 'online'}
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          placeholder={
                            teachingMode === 'online'
                              ? 'City or online region'
                              : 'Full campus street & city'
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                    </div>

                    {teachingMode !== 'online' ? (
                      <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 dark:border-indigo-900/60 dark:bg-indigo-950/20">
                        <p className="text-[11px] font-semibold text-indigo-800 dark:text-indigo-200">
                          Offline Campus & Smart Board Details
                        </p>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                              Classrooms / Halls
                            </label>
                            <input
                              type="text"
                              value={campusRooms}
                              onChange={(e) => setCampusRooms(e.target.value)}
                              placeholder="e.g. 6 Rooms, Hall A & B"
                              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                              Campus Timings
                            </label>
                            <input
                              type="text"
                              value={campusTimings}
                              onChange={(e) => setCampusTimings(e.target.value)}
                              placeholder="e.g. Mon–Sat 8:00 AM – 4:00 PM"
                              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                            />
                          </div>
                        </div>
                        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={smartBoardEnabled}
                            onChange={(e) => setSmartBoardEnabled(e.target.checked)}
                            className="h-4 w-4 rounded border-slate-300 text-blue-600"
                          />
                          <span>
                            Keep Smart Whiteboard enabled for classroom Smart Board / Projector teaching
                          </span>
                        </label>
                      </div>
                    ) : (
                      <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                        Online mode uses live Google Meet classrooms, collaborative Smart Whiteboard, digital attendance, homework, and fee tracking.
                      </p>
                    )}
                  </>
                )}

                {/* Institution & Teacher Selection for Teacher / Student Registration */}
                {mode === 'register' && (portal === 'teacher' || portal === 'student') && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Institution
                      </label>
                      {directoryInstitutes.length > 0 ? (
                        <select
                          value={selectedInstituteId}
                          onChange={(e) => {
                            setSelectedInstituteId(e.target.value);
                            setSelectedTeacherUid('');
                          }}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                        >
                          <option value="">Select institution...</option>
                          {directoryInstitutes.map((inst) => (
                            <option key={inst.id} value={inst.id}>
                              {inst.name}
                              {inst.status === 'pending' ? ' (Pending Founder Approval)' : ''}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={customInstituteName}
                          onChange={(e) => setCustomInstituteName(e.target.value)}
                          placeholder="School / Institution name"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                        />
                      )}
                    </div>

                    {portal === 'student' && (
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Assign Stage 1 Teacher
                        </label>
                        {filteredTeachers.length > 0 ? (
                          <select
                            value={selectedTeacherUid}
                            onChange={(e) => setSelectedTeacherUid(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                          >
                            <option value="">Any teacher in institution...</option>
                            {filteredTeachers.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name}
                                {t.instituteName ? ` (${t.instituteName})` : ''}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={customTeacherName}
                            onChange={(e) => setCustomTeacherName(e.target.value)}
                            placeholder="Teacher name"
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                          />
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter email address"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password (min 6 characters)"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>

                {/* Required Verification Document 1: Institution ID Card (Institute, Teacher, Student) */}
                {mode === 'register' && portal !== 'founder' && (
                  <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-700">
                    <div className="flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                        <IdCard className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                        Institution ID Card (Required)
                      </label>
                      <span className="text-[11px] text-slate-500">PNG, JPG, WEBP or PDF · max 10MB</span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Used by the Founder (and Institution for students) to verify your identity before enabling login.
                    </p>

                    {!idCardFileName ? (
                      <label className="mt-2.5 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-xs font-medium text-slate-600 transition hover:border-blue-500 hover:bg-blue-50/40 dark:border-slate-600 dark:bg-slate-800/50 dark:text-slate-300">
                        <Upload className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                        <span>Upload Institution ID Card</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,application/pdf"
                          onChange={handleIdCardChange}
                          className="hidden"
                        />
                      </label>
                    ) : (
                      <div className="mt-2.5 flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-2.5 dark:border-emerald-900/40 dark:bg-emerald-950/20">
                        <div className="flex min-w-0 items-center gap-2.5">
                          {idCardIsImage && idCardDataBase64 ? (
                            <img
                              src={idCardDataBase64}
                              alt="Institution ID Card preview"
                              className="h-10 w-14 shrink-0 rounded border border-slate-200 object-cover dark:border-slate-700"
                            />
                          ) : (
                            <FileText className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium text-slate-900 dark:text-white">
                              {idCardFileName}
                            </p>
                            <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                              ID Card attached for verification
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setIdCardFileName('');
                            setIdCardDataBase64('');
                            setIdCardIsImage(false);
                          }}
                          className="rounded-md p-1 text-slate-400 hover:bg-white hover:text-slate-700 dark:hover:bg-slate-800"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Required Verification Document 2 (Teacher): Teacher Request to Admin Approval Letter */}
                {mode === 'register' && portal === 'teacher' && (
                  <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-700">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                        <FileSignature className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                        Teacher Request to Admin Approval Letter (Required)
                      </label>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleGenerateTeacherLetter}
                          className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
                        >
                          <Sparkles className="h-3 w-3" />
                          Generate Text
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowFormalDocModal(true)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                        >
                          <Printer className="h-3 w-3" />
                          Print Formal Request
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={5}
                      value={teacherApprovalLetter}
                      onChange={(e) => setTeacherApprovalLetter(e.target.value)}
                      placeholder='Click "Generate Approval Letter" above or write your formal request letter to Admin/Founder...'
                      className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs leading-relaxed dark:border-slate-700 dark:bg-slate-800"
                    />
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400">
                        <Upload className="h-3.5 w-3.5" />
                        {letterFileName ? `Signed letter: ${letterFileName}` : 'Optional: attach signed PDF/DOCX letter'}
                        <input
                          type="file"
                          accept=".pdf,.doc,.docx,.txt,image/png,image/jpeg,image/webp"
                          onChange={handleLetterFileChange}
                          className="hidden"
                        />
                      </label>
                      {letterFileName && (
                        <button
                          type="button"
                          onClick={() => {
                            setLetterFileName('');
                            setLetterDataBase64('');
                          }}
                          className="text-[11px] text-slate-500 hover:text-red-600"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {portal === 'founder' && !founderClaimed && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                    <p className="font-semibold">One-Time Founder Account Initialization</p>
                    <p className="mt-1">
                      This database does not have a Founder account yet. Set a strong password (min 8 chars with uppercase, lowercase, number, and symbol) for{' '}
                      <span className="font-mono font-semibold">{founderEmailHint || 'the Founder email'}</span> to activate admin access.
                    </p>
                  </div>
                )}

                {mode === 'register' && portal !== 'founder' && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/60">
                    <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={acceptedPrivacyPolicy}
                        onChange={(e) => setAcceptedPrivacyPolicy(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span>
                        I have read and accept the{' '}
                        <button
                          type="button"
                          onClick={() => setShowPrivacyModal(true)}
                          className="font-semibold text-blue-600 underline hover:text-blue-700 dark:text-blue-400"
                        >
                          EDU by DeenJourney Privacy Policy &amp; Conduct Governance Terms
                        </button>
                        , including mandatory Admin approval, conduct suspension rules, and parent report review alerts.
                      </span>
                    </label>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-lg bg-slate-900 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600"
                >
                  {loading
                    ? 'Please wait...'
                    : portal === 'founder' && !founderClaimed
                    ? 'Initialize Founder Account & Sign In'
                    : mode === 'register'
                    ? `Submit ${meta.label} Registration for Approval`
                    : portal === 'institute' && instituteLoginAs === 'fee_admin'
                    ? 'Sign In to Fee Collector Portal'
                    : `Sign In to ${meta.label} Portal`}
                </button>
              </form>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <span>Protected by EDU by DeenJourney Governance</span>
              <button
                type="button"
                onClick={() => setShowPrivacyModal(true)}
                className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Privacy Policy
              </button>
            </div>
          </>
        </div>
        )}
        </ViewTransition>
      </div>

      <PrivacyPolicyModal open={showPrivacyModal} onClose={() => setShowPrivacyModal(false)} />

      {/* Printable Formal Account Approval Request Modal */}
      {showFormalDocModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/60 p-4 sm:p-6">
          <div className="mx-auto max-w-6xl rounded-2xl border border-slate-200 bg-slate-50 p-5 shadow-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-950">
            <AccountApprovalLetterStudio
              compactHeader
              initialReferenceNo={pendingStatus?.approval?.trackingId || ''}
              initialName={pendingStatus?.approval?.applicantName || name}
              initialEmail={pendingStatus?.approval?.applicantEmail || email}
              initialPhone={phone}
              initialInstituteId={
                pendingStatus?.approval?.requestedInstituteId || selectedInstituteId || null
              }
              initialInstituteName={
                pendingStatus?.approval?.requestedInstituteName ||
                directoryInstitutes.find((i) => i.id === selectedInstituteId)?.name ||
                customInstituteName ||
                instituteName
              }
              initialIdCardDataUrl={idCardIsImage ? idCardDataBase64 : ''}
              initialIdCardFileName={idCardFileName}
              onApplyPlainText={
                mode === 'register' && portal === 'teacher'
                  ? (plainText) => {
                      setTeacherApprovalLetter(plainText);
                      setShowFormalDocModal(false);
                    }
                  : undefined
              }
              onClose={() => setShowFormalDocModal(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
};
