import React, { useEffect, useRef, useState } from 'react';
import {
  Globe,
  LayoutGrid,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Search,
  Settings,
  Smartphone,
  Sun,
  Tablet,
  X,
} from 'lucide-react';
import { useDeviceLayout, type DeviceModeSetting } from '../../lib/deviceLayout';
import { useEscapeKey, useKeyboardShortcuts } from '../../lib/keyboardShortcuts';
import { BrandLogo } from '../BrandLogo';
import { DeviceModeQuickSwitcher } from './AppSettingsModal';
import { ViewTransition } from './ViewTransition';

export interface AdaptiveNavItem<T extends string = string> {
  id: T;
  label: string;
  shortLabel?: string;
  icon: React.FC<{ className?: string }>;
  badgeCount?: number;
}

interface AdaptiveDashboardShellProps<T extends string> {
  portalSubtitle: string;
  brandHeader?: React.ReactNode;
  navItems: AdaptiveNavItem<T>[];
  primaryPhoneTabIds: T[];
  activeTab: T;
  onSelectTab: (id: T) => void;
  headerTitle?: string;
  headerSubtitle?: string;
  headerTitleIcon?: React.ReactNode;
  headerExtra?: React.ReactNode;
  sidebarFooter?: React.ReactNode;
  darkMode: boolean;
  onToggleDark: () => void;
  onExploreWebsite: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}

function deriveShortLabel(item: AdaptiveNavItem<string>): string {
  if (item.shortLabel) return item.shortLabel;
  const first = item.label.split(/[\s&/]+/)[0] || item.label;
  return first.length > 10 ? `${first.slice(0, 9)}…` : first;
}

export function AdaptiveDashboardShell<T extends string>({
  portalSubtitle,
  brandHeader,
  navItems,
  primaryPhoneTabIds,
  activeTab,
  onSelectTab,
  headerTitle,
  headerSubtitle,
  headerTitleIcon,
  headerExtra,
  sidebarFooter,
  darkMode,
  onToggleDark,
  onExploreWebsite,
  onLogout,
  children,
}: AdaptiveDashboardShellProps<T>) {
  const {
    selectedMode,
    effectiveMode,
    isSimulatedFrame,
    setSelectedMode,
    setSettingsOpen,
  } = useDeviceLayout();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerSearch, setDrawerSearch] = useState('');
  const { setNavShortcuts } = useKeyboardShortcuts();

  const closeDrawer = () => {
    setDrawerOpen(false);
    setDrawerSearch('');
  };

  useEscapeKey(drawerOpen, closeDrawer);

  const onSelectTabRef = useRef(onSelectTab);
  onSelectTabRef.current = onSelectTab;

  const navShortcutKey = navItems
    .slice(0, 5)
    .map((item) => `${item.id}:${item.label}`)
    .join('|');

  useEffect(() => {
    const entries = navItems.slice(0, 5).map((item) => ({
      id: item.id,
      label: item.label,
      onSelect: () => {
        onSelectTabRef.current(item.id);
        setDrawerOpen(false);
      },
    }));
    setNavShortcuts(entries);
    return () => setNavShortcuts([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navShortcutKey, setNavShortcuts]);

  const activeItem = navItems.find((n) => n.id === activeTab);
  const resolvedTitle = headerTitle || activeItem?.label || portalSubtitle;

  const phonePrimaryItems = primaryPhoneTabIds
    .map((id) => navItems.find((item) => item.id === id))
    .filter((item): item is AdaptiveNavItem<T> => Boolean(item))
    .slice(0, 4);

  const handleNavClick = (id: T) => {
    onSelectTab(id);
    closeDrawer();
  };

  const normalizedDrawerQuery = drawerSearch.trim().toLowerCase();
  const filteredNavItems = normalizedDrawerQuery
    ? navItems.filter((item) => item.label.toLowerCase().includes(normalizedDrawerQuery))
    : navItems;

  // Optional quiet top switcher bar ONLY when previewing Phone/Tablet on a wider desktop monitor
  const simulatedTopStrip = isSimulatedFrame ? (
    <div className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-100/95 px-4 py-2 text-xs text-slate-600 backdrop-blur-sm no-print dark:border-slate-800 dark:bg-slate-900/95 dark:text-slate-300">
      <div className="flex items-center gap-2">
        {effectiveMode === 'phone' ? (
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
  ) : null;

  // ============================================================================
  // 1. PHONE MODE (Thumb-zone bottom tab bar + slide-up sheet + 44px touch targets)
  // ============================================================================
  if (effectiveMode === 'phone') {
    return (
      <div
        className={`min-h-screen ${
          isSimulatedFrame
            ? 'bg-slate-200/80 dark:bg-slate-950'
            : 'bg-slate-50 dark:bg-slate-950'
        } text-slate-900 dark:text-slate-100`}
      >
        {simulatedTopStrip}

        <div
          className={`flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950 ${
            isSimulatedFrame
              ? 'mx-auto w-full max-w-[430px] border-x border-slate-200 shadow-2xl dark:border-slate-800'
              : 'w-full'
          }`}
        >
          {/* Compact Phone Top App Bar (56px) */}
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-2.5 backdrop-blur-md no-print dark:border-slate-800 dark:bg-slate-900/95">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="min-w-0 flex-1 text-center">
              <h1 className="truncate font-display text-sm font-bold text-slate-900 dark:text-white">
                {resolvedTitle}
              </h1>
              {headerSubtitle && (
                <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                  {headerSubtitle}
                </p>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {headerExtra}
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-label="Open App and Device Settings"
                title="Settings & Device Mode"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Settings className="h-5 w-5" />
              </button>
            </div>
          </header>

          {/* Main Scrollable Phone Workspace */}
          <main
            data-adaptive-content="true"
            className={`mx-auto w-full flex-1 p-3.5 ${isSimulatedFrame ? 'pb-6' : 'pb-24'}`}
          >
            <ViewTransition transitionKey={`${effectiveMode}:${activeTab}`} variant="tab">
              {children}
            </ViewTransition>
          </main>

          {/* Thumb-Zone Bottom Tab Bar (5 evenly distributed destinations) */}
          <nav
            aria-label="Primary phone navigation"
            className={`pb-safe z-30 border-t border-slate-200 bg-white/95 px-1 pt-1 backdrop-blur-md no-print dark:border-slate-800 dark:bg-slate-900/95 ${
              isSimulatedFrame ? 'sticky bottom-0' : 'fixed bottom-0 left-0 right-0'
            }`}
          >
            <div className="keep-grid-cols grid grid-cols-5 items-center">
              {phonePrimaryItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`compact-btn relative flex min-h-[52px] flex-col items-center justify-center rounded-xl px-1 py-1 transition-colors ${
                      active
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-5 w-5 shrink-0" />
                    <span className="mt-1 max-w-full truncate text-[10px] font-semibold tracking-tight">
                      {deriveShortLabel(item)}
                    </span>
                    {active && (
                      <span
                        aria-hidden="true"
                        className="mt-0.5 h-1 w-4 rounded-full bg-blue-600 dark:bg-blue-400"
                      />
                    )}
                    {item.badgeCount !== undefined && item.badgeCount > 0 && (
                      <span className="absolute right-2 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-blue-600 px-1 font-mono text-[9px] font-bold text-white tabular-nums">
                        {item.badgeCount > 9 ? '9+' : item.badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className={`compact-btn flex min-h-[52px] flex-col items-center justify-center rounded-xl px-1 py-1 transition-colors ${
                  drawerOpen
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <LayoutGrid className="h-5 w-5 shrink-0" />
                <span className="mt-1 text-[10px] font-semibold tracking-tight">All Tools</span>
              </button>
            </div>
          </nav>
        </div>

        {/* Slide-Up Bottom Sheet Menu (Searchable 2-Column All Tools + Quick Device Switcher) */}
        {drawerOpen && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-[2px] no-print"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeDrawer();
            }}
          >
            <ViewTransition
              transitionKey="phone-bottom-sheet"
              variant="sheet-up"
              className="flex max-h-[88vh] w-full max-w-[430px] flex-col rounded-t-3xl border-t border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex justify-center pt-3">
                <div className="h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
              </div>

              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3 dark:border-slate-800">
                <div className="min-w-0">
                  {brandHeader || <BrandLogo size="xs" subtitle={portalSubtitle} stacked />}
                </div>
                <button
                  type="button"
                  onClick={closeDrawer}
                  aria-label="Close menu"
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="pb-safe flex-1 space-y-4 overflow-y-auto p-4">
                {/* Quick Search Filter for Tools */}
                {navItems.length > 6 && (
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={drawerSearch}
                      onChange={(e) => setDrawerSearch(e.target.value)}
                      placeholder="Filter tools..."
                      aria-label="Filter dashboard tools"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                    {drawerSearch && (
                      <button
                        type="button"
                        onClick={() => setDrawerSearch('')}
                        aria-label="Clear filter"
                        className="compact-btn absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {/* All Workspace Navigation Items (Scannable 2-Column Grid on Phone) */}
                {filteredNavItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    No tools match &ldquo;{drawerSearch}&rdquo;.
                  </div>
                ) : (
                  <div
                    className={
                      normalizedDrawerQuery
                        ? 'space-y-1.5'
                        : 'keep-grid-cols grid grid-cols-2 gap-2'
                    }
                  >
                    {filteredNavItems.map((item) => {
                      const Icon = item.icon;
                      const active = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleNavClick(item.id)}
                          className={`relative flex min-h-[52px] items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition active:scale-[0.98] ${
                            active
                              ? 'border-slate-900 bg-slate-900 text-white dark:border-blue-600 dark:bg-blue-600'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          <span className="line-clamp-2 leading-tight">{item.label}</span>
                          {item.badgeCount !== undefined && item.badgeCount > 0 && (
                            <span
                              className={`ml-auto shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                                active
                                  ? 'bg-white/20 text-white'
                                  : 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                              }`}
                            >
                              {item.badgeCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Quick Device Switch Bar (Compact, Below Tools) */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/50">
                  <p className="mb-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Switch View Mode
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
                            closeDrawer();
                          }}
                          className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-colors ${
                            active
                              ? 'bg-slate-900 text-white dark:bg-blue-600'
                              : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Utility Actions */}
                <div className="keep-grid-cols grid grid-cols-2 gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      onExploreWebsite();
                    }}
                    className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Globe className="h-4 w-4" />
                    Website
                  </button>
                  <button
                    type="button"
                    onClick={onToggleDark}
                    className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                    {darkMode ? 'Light Mode' : 'Dark Mode'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      setSettingsOpen(true);
                    }}
                    className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Settings className="h-4 w-4" />
                    Settings
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      onLogout();
                    }}
                    className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign Out
                  </button>
                </div>

                {sidebarFooter && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40">
                    {sidebarFooter}
                  </div>
                )}
              </div>
            </ViewTransition>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // 2. TABLET MODE (Compact 84px Touch Rail + Expandable Full Drawer + 2-Col Canvas)
  // ============================================================================
  if (effectiveMode === 'tablet') {
    return (
      <div
        className={`min-h-screen ${
          isSimulatedFrame
            ? 'bg-slate-200/80 dark:bg-slate-950'
            : 'bg-slate-50 dark:bg-slate-950'
        } text-slate-900 dark:text-slate-100`}
      >
        {simulatedTopStrip}

        <div
          className={`flex min-h-screen bg-slate-50 dark:bg-slate-950 ${
            isSimulatedFrame
              ? 'mx-auto w-full max-w-[920px] border-x border-slate-200 shadow-2xl dark:border-slate-800'
              : 'w-full'
          }`}
        >
          {/* Compact Tablet Touch Rail */}
          <aside className="sticky top-0 flex h-screen w-[84px] shrink-0 flex-col border-r border-slate-200 bg-white no-print dark:border-slate-800 dark:bg-slate-900">
            <div className="flex h-16 items-center justify-center border-b border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                title="Expand full navigation sidebar"
                aria-label="Expand full navigation sidebar"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Menu className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 space-y-1 overflow-y-auto px-1.5 py-2">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    title={item.label}
                    className={`relative flex min-h-[54px] w-full flex-col items-center justify-center rounded-xl px-1 py-1.5 text-center transition-colors ${
                      active
                        ? 'bg-slate-900 text-white dark:bg-blue-600'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-5 w-5 shrink-0" />
                    <span className="mt-1 max-w-full truncate text-[10px] font-medium leading-tight">
                      {deriveShortLabel(item)}
                    </span>
                    {item.badgeCount !== undefined && item.badgeCount > 0 && (
                      <span className="absolute right-1.5 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-blue-600 px-1 font-mono text-[9px] font-bold text-white tabular-nums">
                        {item.badgeCount > 9 ? '9+' : item.badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="flex flex-col items-center gap-1 border-t border-slate-200 p-2 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                title="App & Device Settings"
                aria-label="Open settings"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Settings className="h-5 w-5" />
              </button>
            </div>
          </aside>

          {/* Tablet Right Content Column */}
          <div className="flex min-w-0 flex-1 flex-col">
            <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-md no-print dark:border-slate-800 dark:bg-slate-900/95">
              <div className="flex min-w-0 items-center gap-2">
                {headerTitleIcon}
                <div className="min-w-0">
                  <h1 className="truncate font-display text-sm font-semibold sm:text-base">
                    {resolvedTitle}
                  </h1>
                  {headerSubtitle && (
                    <p className="truncate text-[11px] text-slate-500">{headerSubtitle}</p>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <DeviceModeQuickSwitcher />
                <button
                  type="button"
                  onClick={onExploreWebsite}
                  className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-2.5 text-xs font-semibold text-white hover:bg-blue-700"
                  title="Browse the public website without signing out"
                >
                  <Globe className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Website</span>
                </button>
                {headerExtra}
                <button
                  type="button"
                  onClick={onToggleDark}
                  aria-label="Toggle color theme"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  title="Sign Out"
                  className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            </header>

            <main data-adaptive-content="true" className="mx-auto w-full max-w-5xl flex-1 p-4 sm:p-5">
              <ViewTransition transitionKey={`${effectiveMode}:${activeTab}`} variant="tab">
                {children}
              </ViewTransition>
            </main>
          </div>
        </div>

        {/* Tablet Expandable Full-Label Side Drawer */}
        {drawerOpen && (
          <div
            className="fixed inset-0 z-50 flex bg-slate-950/50 backdrop-blur-[1px] no-print"
            onClick={(e) => {
              if (e.target === e.currentTarget) setDrawerOpen(false);
            }}
          >
            <ViewTransition
              transitionKey="tablet-side-drawer"
              variant="drawer-left"
              className="flex h-full w-72 max-w-[85vw] flex-col border-r border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                <div className="min-w-0">
                  {brandHeader || <BrandLogo size="sm" subtitle={portalSubtitle} stacked />}
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close drawer"
                  className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="flex-1 space-y-1 overflow-y-auto p-3">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      className={`flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-slate-900 text-white dark:bg-blue-600'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      {item.badgeCount !== undefined && item.badgeCount > 0 && (
                        <span className="rounded-md bg-blue-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-blue-700 tabular-nums dark:bg-blue-950 dark:text-blue-300">
                          {item.badgeCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
              {sidebarFooter && (
                <div className="border-t border-slate-200 p-4 text-xs dark:border-slate-800">
                  {sidebarFooter}
                </div>
              )}
            </ViewTransition>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // 3. DESKTOP MODE (Full 256px Sidebar + Full Multi-Column Workspace)
  // ============================================================================
  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <aside className="flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white no-print dark:border-slate-800 dark:bg-slate-900">
        {brandHeader ? (
          <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            {brandHeader}
          </div>
        ) : (
          <div className="flex items-center border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <BrandLogo size="sm" subtitle={portalSubtitle} stacked />
          </div>
        )}

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-blue-600'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badgeCount !== undefined && item.badgeCount > 0 && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    }`}
                  >
                    {item.badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {sidebarFooter && (
          <div className="border-t border-slate-200 p-4 text-xs dark:border-slate-800">
            {sidebarFooter}
          </div>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-6 no-print dark:border-slate-800 dark:bg-slate-900">
          <div className="flex min-w-0 items-center gap-2">
            {headerTitleIcon}
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold sm:text-base">{resolvedTitle}</h1>
              {headerSubtitle && (
                <p className="truncate text-[11px] text-slate-500">{headerSubtitle}</p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <DeviceModeQuickSwitcher />
            <button
              type="button"
              onClick={onExploreWebsite}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700"
              title="Browse the public website without signing out"
            >
              <Globe className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Website</span>
            </button>
            {headerExtra}
            <button
              type="button"
              onClick={onToggleDark}
              aria-label="Toggle light and dark theme"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        <main data-adaptive-content="true" className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          <ViewTransition transitionKey={`${effectiveMode}:${activeTab}`} variant="tab">
            {children}
          </ViewTransition>
        </main>
      </div>
    </div>
  );
}
