import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  CheckSquare,
  Search,
  Video,
  X,
} from 'lucide-react';
import {
  FOCUS_SEARCH_EVENT,
  detectMacPlatform,
  isEditableElement,
} from '../../lib/keyboardShortcuts';

export type SearchScope = 'all' | 'classroom' | 'task';

export interface DashboardSearchItem {
  id: string;
  category: 'classroom' | 'task';
  title: string;
  subtitle: string;
  badge?: string;
  keywords?: string;
  onSelect: () => void;
}

export interface DashboardSearchBarProps {
  query: string;
  onQueryChange: (next: string) => void;
  items: DashboardSearchItem[];
  placeholder?: string;
  className?: string;
}

export function matchesSearchQuery(query: string, ...fields: (string | number | null | undefined)[]): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = fields
    .filter((f) => f !== null && f !== undefined)
    .map((f) => String(f).toLowerCase())
    .join(' ');
  return q.split(/\s+/).every((token) => haystack.includes(token));
}

export const DashboardSearchBar: React.FC<DashboardSearchBarProps> = ({
  query,
  onQueryChange,
  items,
  placeholder = 'Search classrooms, room codes, homework, or active tasks...',
  className = '',
}) => {
  const [scope, setScope] = useState<SearchScope>('all');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const isMac = useMemo(() => detectMacPlatform(), []);

  // Close quick-results popover when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Listen to global Ctrl+K / Cmd+K custom event AND "/" outside editable inputs
  useEffect(() => {
    const focusSearch = () => {
      if (!inputRef.current) return false;
      inputRef.current.focus();
      inputRef.current.select();
      inputRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setOpen(true);
      setActiveIndex(0);
      return true;
    };

    const handleFocusEvent = (e: Event) => {
      if (focusSearch()) {
        e.preventDefault();
      }
    };

    const handleSlashKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableElement(e.target)) return;
      e.preventDefault();
      focusSearch();
    };

    window.addEventListener(FOCUS_SEARCH_EVENT, handleFocusEvent);
    window.addEventListener('keydown', handleSlashKey);
    return () => {
      window.removeEventListener(FOCUS_SEARCH_EVENT, handleFocusEvent);
      window.removeEventListener('keydown', handleSlashKey);
    };
  }, []);

  const trimmed = query.trim();

  const { matchedClassrooms, matchedTasks } = useMemo(() => {
    const filtered = items.filter((item) => {
      if (scope !== 'all' && item.category !== scope) return false;
      return matchesSearchQuery(trimmed, item.title, item.subtitle, item.badge, item.keywords);
    });
    return {
      matchedClassrooms: filtered.filter((i) => i.category === 'classroom'),
      matchedTasks: filtered.filter((i) => i.category === 'task'),
    };
  }, [items, scope, trimmed]);

  const visibleClassrooms = useMemo(() => matchedClassrooms.slice(0, 6), [matchedClassrooms]);
  const visibleTasks = useMemo(() => matchedTasks.slice(0, 8), [matchedTasks]);
  const flatVisibleItems = useMemo(
    () => [...visibleClassrooms, ...visibleTasks],
    [visibleClassrooms, visibleTasks]
  );

  // Reset highlight index when query/scope changes
  useEffect(() => {
    setActiveIndex(0);
  }, [trimmed, scope]);

  const totalMatches = matchedClassrooms.length + matchedTasks.length;

  const handleSelectItem = (item: DashboardSearchItem) => {
    setOpen(false);
    item.onSelect();
  };

  return (
    <div ref={containerRef} className={`relative mb-3.5 sm:mb-5 no-print ${className}`}>
      <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xs sm:flex-row sm:items-center sm:p-2 dark:border-slate-800 dark:bg-slate-900">
        {/* Search Input */}
        <div className="relative flex flex-1 items-center">
          <Search
            className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              onQueryChange(e.target.value);
              setOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && open && flatVisibleItems.length > 0) {
                e.preventDefault();
                setActiveIndex((prev) => (prev + 1) % flatVisibleItems.length);
                return;
              }
              if (e.key === 'ArrowUp' && open && flatVisibleItems.length > 0) {
                e.preventDefault();
                setActiveIndex((prev) =>
                  prev <= 0 ? flatVisibleItems.length - 1 : prev - 1
                );
                return;
              }
              if (e.key === 'Enter' && open && trimmed && flatVisibleItems.length > 0) {
                const chosen = flatVisibleItems[activeIndex] || flatVisibleItems[0];
                if (chosen) {
                  e.preventDefault();
                  handleSelectItem(chosen);
                }
                return;
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                if (open) {
                  setOpen(false);
                } else if (query) {
                  onQueryChange('');
                }
                inputRef.current?.blur();
              }
            }}
            placeholder={placeholder}
            aria-label="Filter classrooms and active tasks"
            className="w-full rounded-lg bg-transparent py-2 pl-9 pr-20 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white dark:placeholder:text-slate-500"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                onQueryChange('');
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="compact-btn absolute right-2 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              <X className="h-3 w-3" />
              Clear
            </button>
          ) : (
            <kbd
              title={`Press ${isMac ? 'Cmd+K' : 'Ctrl+K'} or / to search`}
              className="pointer-events-none absolute right-2.5 hidden items-center gap-0.5 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500 sm:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
            >
              {isMac ? '⌘K' : 'Ctrl+K'}
            </kbd>
          )}
        </div>

        {/* Scope Filter Switcher (Collapsed on idle mobile screens to save vertical space) */}
        <div
          role="group"
          aria-label="Search scope"
          className={`${
            open || trimmed ? 'flex' : 'hidden sm:flex'
          } shrink-0 items-center gap-1 border-t border-slate-100 pt-2 sm:border-l sm:border-t-0 sm:pl-2 sm:pt-0 dark:border-slate-800`}
        >
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'classroom', label: 'Classrooms' },
              { id: 'task', label: 'Active Tasks' },
            ] as { id: SearchScope; label: string }[]
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setScope(opt.id);
                if (trimmed) setOpen(true);
              }}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition ${
                scope === opt.id
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Active Filter Status Line */}
      {trimmed && (
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500 dark:text-slate-400">
          <span className="tabular-nums">
            Found <strong className="text-slate-800 dark:text-slate-200">{matchedClassrooms.length}</strong>{' '}
            {matchedClassrooms.length === 1 ? 'classroom' : 'classrooms'} and{' '}
            <strong className="text-slate-800 dark:text-slate-200">{matchedTasks.length}</strong> active{' '}
            {matchedTasks.length === 1 ? 'task' : 'tasks'} for &ldquo;{trimmed}&rdquo;
          </span>
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            className="compact-btn font-medium text-blue-600 hover:underline dark:text-blue-400"
          >
            {open ? 'Hide quick results' : 'Show quick results'}
          </button>
        </div>
      )}

      {/* Instant Quick-Jump Results Dropdown */}
      {open && trimmed && (
        <div className="absolute left-0 right-0 top-full z-40 mt-2 max-h-96 overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-700 dark:bg-slate-900">
          {totalMatches === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                No matching classrooms or active tasks
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Try a classroom title, subject, room code, homework name, or pending approval keyword.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {visibleClassrooms.length > 0 && (
                <div>
                  <p className="mb-1.5 flex items-center justify-between px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <span>Classrooms</span>
                    <span className="font-mono tabular-nums">{matchedClassrooms.length}</span>
                  </p>
                  <div className="space-y-1">
                    {visibleClassrooms.map((item, idx) => {
                      const highlighted = activeIndex === idx;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => handleSelectItem(item)}
                          className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition ${
                            highlighted
                              ? 'bg-blue-50 dark:bg-blue-950/50'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                              <Video className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                                {item.title}
                              </p>
                              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                                {item.subtitle}
                              </p>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            {item.badge && (
                              <span className="font-mono text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                {item.badge}
                              </span>
                            )}
                            <ArrowUpRight className="h-4 w-4 text-slate-400" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {visibleTasks.length > 0 && (
                <div>
                  <p className="mb-1.5 flex items-center justify-between px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <span>Active Tasks</span>
                    <span className="font-mono tabular-nums">{matchedTasks.length}</span>
                  </p>
                  <div className="space-y-1">
                    {visibleTasks.map((item, idx) => {
                      const flatIdx = visibleClassrooms.length + idx;
                      const highlighted = activeIndex === flatIdx;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(flatIdx)}
                          onClick={() => handleSelectItem(item)}
                          className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition ${
                            highlighted
                              ? 'bg-blue-50 dark:bg-blue-950/50'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                              <CheckSquare className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                                {item.title}
                              </p>
                              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                                {item.subtitle}
                              </p>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            {item.badge && (
                              <span className="font-mono text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                {item.badge}
                              </span>
                            )}
                            <ArrowUpRight className="h-4 w-4 text-slate-400" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between border-t border-slate-100 px-2 pt-2 text-[11px] text-slate-400 dark:border-slate-800">
                <span>Use ↑ ↓ to highlight · Enter to open</span>
                <span>Esc to close</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
