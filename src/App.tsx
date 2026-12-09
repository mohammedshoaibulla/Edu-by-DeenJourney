import React, { useEffect, useState } from 'react';
import { AuthPortals } from './components/AuthPortals';
import { ClassroomStudio } from './components/ClassroomStudio';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FeeAdminDashboard } from './components/FeeAdminDashboard';
import { FounderDashboard } from './components/FounderDashboard';
import { InstituteDashboard } from './components/InstituteDashboard';
import { ParentDashboard } from './components/ParentDashboard';
import { PublicFormPage } from './components/PublicFormPage';
import { PublicSite } from './components/PublicSite';
import { StudentDashboard } from './components/StudentDashboard';
import { TeacherDashboard } from './components/TeacherDashboard';
import { apiFetch, getSessionToken, setSessionToken } from './lib/api';
import { DeviceLayoutProvider } from './lib/deviceLayout';
import { KeyboardShortcutsProvider } from './lib/keyboardShortcuts';
import { AppSettingsModal } from './components/edu/AppSettingsModal';
import { KeyboardShortcutsModal } from './components/edu/KeyboardShortcutsModal';
import { logout as firebaseLogout } from './lib/firebase';
import type { AuthUser, Classroom, UserRole } from './types';

type ActiveRoute =
  | { kind: 'public'; initialView?: string }
  | { kind: 'public_form'; slug: string }
  | { kind: 'auth'; portal: UserRole; inviteToken?: string | null }
  | { kind: 'dashboard' }
  | { kind: 'studio'; classroom: Classroom };

function getInitialRoute(): ActiveRoute {
  const params = new URLSearchParams(window.location.search);
  const formSlug = params.get('form');
  if (formSlug) return { kind: 'public_form', slug: formSlug };
  const invite = params.get('invite');
  if (invite) return { kind: 'auth', portal: 'teacher', inviteToken: invite };
  return { kind: 'public' };
}

export default function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [route, setRoute] = useState<ActiveRoute>(getInitialRoute);

  // Restore the signed-in user after a page refresh (token lives in sessionStorage).
  useEffect(() => {
    if (!getSessionToken()) return;
    let cancelled = false;
    apiFetch<{ user: AuthUser }>('/api/auth/me')
      .then((res) => {
        if (cancelled || !res.user) return;
        setUser(res.user);
        setRoute((prev) => (prev.kind === 'public' ? { kind: 'dashboard' } : prev));
      })
      .catch(() => setSessionToken(null));
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync Tailwind v4 class-based dark mode (White Light theme by default)
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const toggleDark = () => setDarkMode((v) => !v);

  const clearQueryAndGoHome = () => {
    if (window.location.search) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    setRoute({ kind: 'public' });
  };

  const handleExploreWebsite = (initialView?: string) => {
    setRoute({ kind: 'public', initialView });
  };

  const handleAuthenticated = (authedUser: AuthUser) => {
    setUser(authedUser);
    if (window.location.search) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    setRoute({ kind: 'dashboard' });
  };

  const handleLogout = async () => {
    setSessionToken(null);
    setUser(null);
    await firebaseLogout().catch(() => {});
    setRoute({ kind: 'public' });
  };

  const handleOpenPublicForm = (slug: string) => {
    const nextUrl = `${window.location.pathname}?form=${encodeURIComponent(slug)}`;
    window.history.pushState({}, '', nextUrl);
    setRoute({ kind: 'public_form', slug });
  };

  const handleOpenPortal = (portal: UserRole) => {
    // If already logged into this portal role, go straight to dashboard without forcing re-login
    if (
      user &&
      (user.role === portal ||
        (portal === 'student' && user.role === 'parent') ||
        (portal === 'institute' && user.role === 'fee_admin'))
    ) {
      setRoute({ kind: 'dashboard' });
      return;
    }
    setRoute({ kind: 'auth', portal });
  };

  return (
    <ErrorBoundary>
      <DeviceLayoutProvider>
        <KeyboardShortcutsProvider onToggleDark={toggleDark}>
          <AppSettingsModal
            darkMode={darkMode}
            onToggleDark={toggleDark}
            user={user}
            onLogout={user ? handleLogout : undefined}
          />
          <KeyboardShortcutsModal />
          {route.kind === 'public_form' ? (
        <PublicFormPage slug={route.slug} onBackHome={clearQueryAndGoHome} />
      ) : route.kind === 'auth' ? (
        <AuthPortals
          initialPortal={route.portal}
          inviteToken={route.inviteToken}
          onAuthenticated={handleAuthenticated}
          onBackHome={clearQueryAndGoHome}
        />
      ) : route.kind === 'studio' && user ? (
        <ClassroomStudio
          classroom={route.classroom}
          user={user}
          onExit={() => setRoute({ kind: 'dashboard' })}
        />
      ) : route.kind === 'dashboard' && user ? (
        user.role === 'founder' ? (
          <FounderDashboard
            user={user}
            darkMode={darkMode}
            onToggleDark={toggleDark}
            onOpenClassroom={(classroom) => setRoute({ kind: 'studio', classroom })}
            onExploreWebsite={handleExploreWebsite}
            onLogout={handleLogout}
          />
        ) : user.role === 'institute' ? (
          <InstituteDashboard
            user={user}
            darkMode={darkMode}
            onToggleDark={toggleDark}
            onOpenClassroom={(classroom) => setRoute({ kind: 'studio', classroom })}
            onExploreWebsite={handleExploreWebsite}
            onLogout={handleLogout}
          />
        ) : user.role === 'fee_admin' ? (
          <FeeAdminDashboard
            user={user}
            darkMode={darkMode}
            onToggleDark={toggleDark}
            onExploreWebsite={handleExploreWebsite}
            onLogout={handleLogout}
          />
        ) : user.role === 'teacher' ? (
          <TeacherDashboard
            user={user}
            darkMode={darkMode}
            onToggleDark={toggleDark}
            onOpenClassroom={(classroom) => setRoute({ kind: 'studio', classroom })}
            onExploreWebsite={handleExploreWebsite}
            onLogout={handleLogout}
          />
        ) : user.role === 'parent' ? (
          <ParentDashboard
            user={user}
            darkMode={darkMode}
            onToggleDark={toggleDark}
            onExploreWebsite={handleExploreWebsite}
            onLogout={handleLogout}
          />
        ) : (
          <StudentDashboard
            user={user}
            darkMode={darkMode}
            onToggleDark={toggleDark}
            onOpenClassroom={(classroom) => setRoute({ kind: 'studio', classroom })}
            onExploreWebsite={handleExploreWebsite}
            onLogout={handleLogout}
          />
        )
      ) : (
        <PublicSite
          darkMode={darkMode}
          onToggleDark={toggleDark}
          onOpenPortal={handleOpenPortal}
          onOpenPublicForm={handleOpenPublicForm}
          currentUser={user}
          initialView={route.kind === 'public' ? route.initialView : undefined}
          onReturnToDashboard={() => setRoute({ kind: 'dashboard' })}
          onLogout={handleLogout}
        />
      )}
        </KeyboardShortcutsProvider>
      </DeviceLayoutProvider>
    </ErrorBoundary>
  );
}
