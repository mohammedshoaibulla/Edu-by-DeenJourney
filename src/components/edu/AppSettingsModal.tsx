import React from 'react';
import {
  Check,
  Keyboard,
  Monitor,
  Moon,
  RotateCcw,
  Settings,
  Smartphone,
  Sparkles,
  Sun,
  Tablet,
  Type,
  Hand,
  LogOut,
  X,
} from 'lucide-react';
import {
  useDeviceLayout,
  type DeviceModeSetting,
  type TextScaleSetting,
} from '../../lib/deviceLayout';
import { useEscapeKey, useKeyboardShortcuts } from '../../lib/keyboardShortcuts';
import type { AuthUser } from '../../types';

interface AppSettingsModalProps {
  darkMode: boolean;
  onToggleDark: () => void;
  user?: AuthUser | null;
  onLogout?: () => void;
}

const DEVICE_OPTIONS: {
  id: DeviceModeSetting;
  label: string;
  tagline: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  {
    id: 'auto',
    label: 'Auto',
    tagline: 'Adapts automatically to your screen',
    icon: Sparkles,
  },
  {
    id: 'phone',
    label: 'Phone',
    tagline: 'Bottom thumb bar & single-column mobile UI',
    icon: Smartphone,
  },
  {
    id: 'tablet',
    label: 'Tablet',
    tagline: 'Compact touch rail & 2-column iPad layout',
    icon: Tablet,
  },
  {
    id: 'desktop',
    label: 'Desktop',
    tagline: 'Full sidebar & wide multi-column view',
    icon: Monitor,
  },
];

export const DeviceModeQuickSwitcher: React.FC<{
  compact?: boolean;
  showSettingsButton?: boolean;
}> = ({ compact = false, showSettingsButton = true }) => {
  const { selectedMode, effectiveMode, setSelectedMode, setSettingsOpen } = useDeviceLayout();

  const quickModes: { id: DeviceModeSetting; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'phone', label: 'Phone', icon: Smartphone },
    { id: 'tablet', label: 'Tablet', icon: Tablet },
    { id: 'desktop', label: 'Desktop', icon: Monitor },
  ];

  return (
    <div className="flex items-center gap-1.5">
      {!compact && (
        <div
          className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100/90 p-0.5 dark:border-slate-700 dark:bg-slate-800/90"
          role="group"
          aria-label="Switch device view mode"
        >
          {quickModes.map((m) => {
            const Icon = m.icon;
            const isActive =
              selectedMode === m.id || (selectedMode === 'auto' && effectiveMode === m.id);
            const isForced = selectedMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMode(isForced ? 'auto' : m.id)}
                title={
                  isForced
                    ? `${m.label} mode active (click again for Auto)`
                    : `Switch UI to ${m.label} view`
                }
                aria-pressed={isActive}
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                  isActive
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-blue-600 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden xl:inline">{m.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {showSettingsButton && (
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          title="App & Device Layout Settings"
          aria-label="Open App and Device Settings"
          className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 ${
            compact ? 'min-h-[44px] min-w-[44px] px-2.5' : 'h-9 px-2.5 text-xs font-medium'
          }`}
        >
          <Settings className="h-4 w-4 shrink-0" />
          {!compact && <span className="hidden md:inline">Settings</span>}
        </button>
      )}
    </div>
  );
};

export const AppSettingsModal: React.FC<AppSettingsModalProps> = ({
  darkMode,
  onToggleDark,
  user,
  onLogout,
}) => {
  const {
    selectedMode,
    effectiveMode,
    touchFriendly,
    textScale,
    settingsOpen,
    setSelectedMode,
    setTouchFriendly,
    setTextScale,
    setSettingsOpen,
    resetDisplaySettings,
  } = useDeviceLayout();
  const { setShortcutsOpen, isMac } = useKeyboardShortcuts();

  useEscapeKey(settingsOpen, () => setSettingsOpen(false));

  if (!settingsOpen) return null;

  const isPhoneLayout = effectiveMode === 'phone';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-[2px] sm:items-center sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setSettingsOpen(false);
      }}
    >
      <div
        className={`w-full overflow-hidden border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 ${
          isPhoneLayout
            ? 'max-h-[88vh] max-w-[430px] rounded-t-3xl'
            : 'max-h-[90vh] max-w-lg rounded-2xl'
        }`}
      >
        {isPhoneLayout && (
          <div className="flex justify-center pt-3">
            <div className="h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
          </div>
        )}

        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-blue-600">
              <Settings className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="app-settings-title"
                className="font-display text-base font-bold text-slate-900 dark:text-white"
              >
                App &amp; Device Settings
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Active view: <span className="font-semibold capitalize">{effectiveMode}</span>
                {selectedMode === 'auto' ? ' (Auto-detected)' : ' (Custom selected)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            aria-label="Close settings"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[70vh] space-y-5 overflow-y-auto p-5">
          {/* Device Layout Mode */}
          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Device Layout Mode
              </label>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Instant UI switch
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {DEVICE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = selectedMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedMode(opt.id)}
                    className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50/70 text-slate-900 dark:border-blue-500 dark:bg-blue-950/40 dark:text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <Icon
                        className={`h-5 w-5 ${
                          active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      />
                      {active && (
                        <Check className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      )}
                    </div>
                    <p className="mt-2 text-sm font-semibold">{opt.label}</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                      {opt.tagline}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Touch & Readability Controls */}
          <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Comfort &amp; Accessibility
            </p>

            {/* Touch-friendly buttons toggle */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-3 dark:border-slate-800">
              <div className="flex items-start gap-2.5">
                <Hand className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Touch-Friendly Controls
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Larger 44px+ buttons and thumb-friendly spacing for phones and tablets
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={touchFriendly}
                onClick={() => setTouchFriendly(!touchFriendly)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  touchFriendly ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    touchFriendly ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Text Size */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-3 dark:border-slate-800">
              <div className="flex items-start gap-2.5">
                <Type className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Text Size
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Increase text clarity during live classes
                  </p>
                </div>
              </div>
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                {(['standard', 'large'] as TextScaleSetting[]).map((size) => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => setTextScale(size)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                      textScale === size
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-blue-600 dark:text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </div>

            {/* Theme */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-3 dark:border-slate-800">
              <div className="flex items-start gap-2.5">
                {darkMode ? (
                  <Moon className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
                ) : (
                  <Sun className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                )}
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Appearance Theme
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Switch between crisp daylight and low-glare dark mode
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleDark}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                {darkMode ? 'Light' : 'Dark'}
              </button>
            </div>

            {/* Keyboard Shortcuts Guide */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-3 dark:border-slate-800">
              <div className="flex items-start gap-2.5">
                <Keyboard className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Keyboard Shortcuts
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Press {isMac ? '⌘K' : 'Ctrl+K'} to search, Esc to close modals, or ? anytime
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen(false);
                  setShortcutsOpen(true);
                }}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                View All (?)
              </button>
            </div>
          </div>

          {/* Account Summary when signed in */}
          {user && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                  {user.name}
                </p>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {user.email} · <span className="capitalize">{user.role}</span>
                </p>
              </div>
              {onLogout && (
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen(false);
                    onLogout();
                  }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/70 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900/80">
          <button
            type="button"
            onClick={resetDisplaySettings}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset to Auto
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
