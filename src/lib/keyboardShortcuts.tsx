import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useDeviceLayout } from './deviceLayout';

export const FOCUS_SEARCH_EVENT = 'edu:focus-search';

export interface NavShortcutEntry {
  id: string;
  label: string;
  onSelect: () => void;
}

interface EscapeEntry {
  id: number;
  handler: () => void;
}

interface KeyboardShortcutsContextValue {
  shortcutsOpen: boolean;
  setShortcutsOpen: (open: boolean) => void;
  toggleShortcuts: () => void;
  isMac: boolean;
  navShortcuts: NavShortcutEntry[];
  setNavShortcuts: (entries: NavShortcutEntry[]) => void;
  registerEscape: (handler: () => void) => () => void;
  focusDashboardSearch: () => void;
}

const KeyboardShortcutsContext = createContext<KeyboardShortcutsContextValue | null>(null);

export function isEditableElement(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return Boolean(el.closest('[contenteditable="true"]'));
}

export function detectMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');
}

interface KeyboardShortcutsProviderProps {
  onToggleDark: () => void;
  children: React.ReactNode;
}

export const KeyboardShortcutsProvider: React.FC<KeyboardShortcutsProviderProps> = ({
  onToggleDark,
  children,
}) => {
  const { setSelectedMode, settingsOpen, setSettingsOpen } = useDeviceLayout();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [navShortcuts, setNavShortcuts] = useState<NavShortcutEntry[]>([]);
  const isMac = useMemo(() => detectMacPlatform(), []);

  const escapeStackRef = useRef<EscapeEntry[]>([]);
  const nextEscapeIdRef = useRef(1);
  const navShortcutsRef = useRef<NavShortcutEntry[]>([]);
  navShortcutsRef.current = navShortcuts;

  const onToggleDarkRef = useRef(onToggleDark);
  onToggleDarkRef.current = onToggleDark;

  const settingsOpenRef = useRef(settingsOpen);
  settingsOpenRef.current = settingsOpen;

  const registerEscape = useCallback((handler: () => void) => {
    const id = nextEscapeIdRef.current++;
    escapeStackRef.current.push({ id, handler });
    return () => {
      escapeStackRef.current = escapeStackRef.current.filter((entry) => entry.id !== id);
    };
  }, []);

  const toggleShortcuts = useCallback(() => {
    setShortcutsOpen((prev) => !prev);
  }, []);

  const focusDashboardSearch = useCallback(() => {
    // Close overlays so the search bar is immediately accessible
    setShortcutsOpen(false);
    setSettingsOpen(false);

    const handled = !window.dispatchEvent(
      new CustomEvent(FOCUS_SEARCH_EVENT, { cancelable: true })
    );
    if (handled) return;

    // Fallback: focus any visible search input on the current page (e.g. Approval Tracker)
    const fallbackInput = document.querySelector<HTMLInputElement>(
      'input[type="search"], input[placeholder*="Search"], input[placeholder*="Tracking"]'
    );
    if (fallbackInput) {
      fallbackInput.focus();
      fallbackInput.select();
      fallbackInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [setSettingsOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const mod = e.metaKey || e.ctrlKey;
      const editable = isEditableElement(e.target);

      // 1. Escape — close the topmost active modal / drawer / popover
      if (e.key === 'Escape') {
        const top = escapeStackRef.current[escapeStackRef.current.length - 1];
        if (top) {
          e.preventDefault();
          top.handler();
          return;
        }
      }

      // 2. Ctrl+K / Cmd+K — instant dashboard search focus (works anywhere)
      if (mod && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        focusDashboardSearch();
        return;
      }

      // 3. Ctrl+, / Cmd+, — open or close App & Device Settings
      if (mod && !e.altKey && e.key === ',') {
        e.preventDefault();
        setShortcutsOpen(false);
        setSettingsOpen(!settingsOpenRef.current);
        return;
      }

      // Guard remaining non-Ctrl shortcuts when typing inside inputs
      if (editable) return;

      // 4. "?" — toggle Keyboard Shortcuts reference modal
      if (!mod && !e.altKey && e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      // 5. Alt + key power-user navigation & layout shortcuts
      if (e.altKey && !mod) {
        const keyLower = e.key.toLowerCase();

        // Alt+1 .. Alt+5 -> switch active dashboard primary tabs
        if (keyLower >= '1' && keyLower <= '5') {
          const idx = Number(keyLower) - 1;
          const target = navShortcutsRef.current[idx];
          if (target) {
            e.preventDefault();
            setShortcutsOpen(false);
            setSettingsOpen(false);
            target.onSelect();
          }
          return;
        }

        if (keyLower === 's') {
          e.preventDefault();
          setShortcutsOpen(false);
          setSettingsOpen(!settingsOpenRef.current);
          return;
        }
        if (keyLower === 'm') {
          e.preventDefault();
          setSelectedMode('phone');
          return;
        }
        if (keyLower === 't') {
          e.preventDefault();
          setSelectedMode('tablet');
          return;
        }
        if (keyLower === 'd') {
          e.preventDefault();
          setSelectedMode('desktop');
          return;
        }
        if (keyLower === 'a') {
          e.preventDefault();
          setSelectedMode('auto');
          return;
        }
        if (keyLower === 'l') {
          e.preventDefault();
          onToggleDarkRef.current();
          return;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [focusDashboardSearch, setSelectedMode, setSettingsOpen]);

  const value = useMemo<KeyboardShortcutsContextValue>(
    () => ({
      shortcutsOpen,
      setShortcutsOpen,
      toggleShortcuts,
      isMac,
      navShortcuts,
      setNavShortcuts,
      registerEscape,
      focusDashboardSearch,
    }),
    [shortcutsOpen, toggleShortcuts, isMac, navShortcuts, registerEscape, focusDashboardSearch]
  );

  return (
    <KeyboardShortcutsContext.Provider value={value}>
      {children}
    </KeyboardShortcutsContext.Provider>
  );
};

export function useKeyboardShortcuts(): KeyboardShortcutsContextValue {
  const ctx = useContext(KeyboardShortcutsContext);
  if (!ctx) {
    throw new Error('useKeyboardShortcuts must be used inside KeyboardShortcutsProvider');
  }
  return ctx;
}

/**
 * Registers an Escape-key dismissal handler on the LIFO modal stack while `active` is true.
 * Safe to call even if a component is rendered outside the provider (falls back gracefully).
 */
export function useEscapeKey(active: boolean, onEscape: () => void): void {
  const ctx = useContext(KeyboardShortcutsContext);
  const handlerRef = useRef(onEscape);
  handlerRef.current = onEscape;

  useEffect(() => {
    if (!active) return;
    if (ctx) {
      return ctx.registerEscape(() => handlerRef.current());
    }
    const fallback = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        handlerRef.current();
      }
    };
    window.addEventListener('keydown', fallback);
    return () => window.removeEventListener('keydown', fallback);
  }, [active, ctx]);
}
