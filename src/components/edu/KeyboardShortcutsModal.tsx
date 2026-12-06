import React from 'react';
import { Keyboard, X } from 'lucide-react';
import { useEscapeKey, useKeyboardShortcuts } from '../../lib/keyboardShortcuts';

const KeyCap: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <kbd className="inline-flex min-w-[24px] items-center justify-center rounded-md border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700 shadow-[0_1px_0_rgba(15,23,42,0.08)] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
    {children}
  </kbd>
);

const ShortcutRow: React.FC<{ label: string; keys: string[] }> = ({ label, keys }) => (
  <div className="flex items-center justify-between gap-4 py-2">
    <span className="text-xs text-slate-700 dark:text-slate-300">{label}</span>
    <span className="flex shrink-0 items-center gap-1">
      {keys.map((k, idx) => (
        <React.Fragment key={`${label}-${k}-${idx}`}>
          {idx > 0 && <span className="text-[10px] text-slate-400">+</span>}
          <KeyCap>{k}</KeyCap>
        </React.Fragment>
      ))}
    </span>
  </div>
);

export const KeyboardShortcutsModal: React.FC = () => {
  const { shortcutsOpen, setShortcutsOpen, isMac, navShortcuts } = useKeyboardShortcuts();

  useEscapeKey(shortcutsOpen, () => setShortcutsOpen(false));

  if (!shortcutsOpen) return null;

  const modKey = isMac ? '⌘' : 'Ctrl';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px] no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="keyboard-shortcuts-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setShortcutsOpen(false);
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-blue-600">
              <Keyboard className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="keyboard-shortcuts-title"
                className="font-display text-base font-bold text-slate-900 dark:text-white"
              >
                Keyboard Shortcuts
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Navigate classrooms, tasks, modals, and views without leaving the keyboard
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShortcutsOpen(false)}
            aria-label="Close keyboard shortcuts"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[72vh] space-y-5 overflow-y-auto p-5">
          {/* Search & Modals */}
          <div>
            <p className="mb-1 text-xs font-semibold text-slate-900 dark:text-slate-100">
              Search &amp; Overlays
            </p>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              <ShortcutRow label="Focus dashboard search (classrooms & tasks)" keys={[modKey, 'K']} />
              <ShortcutRow label="Quick focus search (outside inputs)" keys={['/']} />
              <ShortcutRow label="Move through search results" keys={['↑', '↓']} />
              <ShortcutRow label="Open highlighted search result" keys={['Enter']} />
              <ShortcutRow label="Close active modal, drawer, or search dropdown" keys={['Esc']} />
              <ShortcutRow label="Show or hide this shortcuts guide" keys={['?']} />
            </div>
          </div>

          {/* Active Dashboard Quick Tabs */}
          {navShortcuts.length > 0 && (
            <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
              <p className="mb-1 text-xs font-semibold text-slate-900 dark:text-slate-100">
                Quick Workspace Navigation
              </p>
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {navShortcuts.slice(0, 5).map((item, idx) => (
                  <ShortcutRow
                    key={item.id}
                    label={`Open ${item.label}`}
                    keys={['Alt', String(idx + 1)]}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Device View & Display */}
          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <p className="mb-1 text-xs font-semibold text-slate-900 dark:text-slate-100">
              Device Mode &amp; Settings
            </p>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              <ShortcutRow label="Open App & Device Settings" keys={[modKey, ',']} />
              <ShortcutRow label="Switch to Phone view" keys={['Alt', 'M']} />
              <ShortcutRow label="Switch to Tablet view" keys={['Alt', 'T']} />
              <ShortcutRow label="Switch to Desktop view" keys={['Alt', 'D']} />
              <ShortcutRow label="Reset to Auto screen detection" keys={['Alt', 'A']} />
              <ShortcutRow label="Toggle Light / Dark theme" keys={['Alt', 'L']} />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/70 px-5 py-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
          <span>
            Press <KeyCap>Esc</KeyCap> anytime to dismiss
          </span>
          <button
            type="button"
            onClick={() => setShortcutsOpen(false)}
            className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
