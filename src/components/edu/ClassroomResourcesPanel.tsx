import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Link2,
  Pin,
  PinOff,
  Plus,
  Presentation,
  Search,
  StickyNote,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { apiFetch, fileToBase64 } from '../../lib/api';
import type { Classroom, ClassroomResource, ResourceCategory } from '../../types';

interface ClassroomResourcesPanelProps {
  /** 'studio' = compact rail inside live Classroom Studio; 'library' = full dashboard view */
  variant: 'studio' | 'library';
  /** Required in 'studio' mode; optional classroom selector list in 'library' mode */
  classroomId?: string;
  classroomTitle?: string;
  classrooms?: Classroom[];
  canManage: boolean;
  /** Incrementing number triggered by live WebSocket updates */
  refreshSignal?: number;
  /** Optional callback for studio to pin a resource note/link onto the live whiteboard */
  onInsertToBoard?: (title: string, lines: string[]) => void;
  /** Optional callback to report total resource count back to parent tab badge */
  onCountChange?: (count: number) => void;
}

const CATEGORY_OPTIONS: { id: ResourceCategory; label: string }[] = [
  { id: 'notes', label: 'Lecture Notes' },
  { id: 'slides', label: 'Slides / PPT' },
  { id: 'worksheet', label: 'Worksheet / Practice' },
  { id: 'video', label: 'Recorded Video / Clip' },
  { id: 'link', label: 'Web Link / Simulation' },
  { id: 'reference', label: 'Reference Material' },
];

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getCategoryIcon(category: ResourceCategory, resourceType: ClassroomResource['resourceType']) {
  if (resourceType === 'link') return Link2;
  if (resourceType === 'note') return StickyNote;
  switch (category) {
    case 'slides':
      return Presentation;
    case 'worksheet':
      return FileSpreadsheet;
    case 'video':
      return Video;
    case 'reference':
      return BookOpen;
    default:
      return FileText;
  }
}

export const ClassroomResourcesPanel: React.FC<ClassroomResourcesPanelProps> = ({
  variant,
  classroomId,
  classroomTitle,
  classrooms = [],
  canManage,
  refreshSignal = 0,
  onInsertToBoard,
  onCountChange,
}) => {
  const [resources, setResources] = useState<ClassroomResource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Filtering
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [classroomFilter, setClassroomFilter] = useState<string>(classroomId || 'all');
  const [expandedNoteId, setExpandedNoteId] = useState<string | null>(null);

  // Upload / Share Form
  const [showForm, setShowForm] = useState(false);
  const [targetClassroomId, setTargetClassroomId] = useState<string>(
    classroomId || classrooms[0]?.id || ''
  );
  const [resourceType, setResourceType] = useState<'file' | 'link' | 'note'>('file');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ResourceCategory>('notes');
  const [externalUrl, setExternalUrl] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pinned, setPinned] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (classroomId) {
      setTargetClassroomId(classroomId);
      setClassroomFilter(classroomId);
    } else if (!targetClassroomId && classrooms.length > 0) {
      setTargetClassroomId(classrooms[0].id);
    }
  }, [classroomId, classrooms, targetClassroomId]);

  const loadResources = useCallback(async () => {
    setError('');
    try {
      const endpoint =
        variant === 'studio' && classroomId
          ? `/api/classrooms/${encodeURIComponent(classroomId)}/resources`
          : '/api/resources';
      const res = await apiFetch<{ resources: ClassroomResource[] }>(endpoint);
      const list = res.resources || [];
      setResources(list);
      onCountChange?.(list.length);
    } catch (err: any) {
      setError(err?.message || 'Unable to load learning resources.');
    } finally {
      setLoading(false);
    }
  }, [variant, classroomId, onCountChange]);

  useEffect(() => {
    void loadResources();
  }, [loadResources, refreshSignal]);

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setCategory('notes');
    setExternalUrl('');
    setNoteContent('');
    setSelectedFile(null);
    setPinned(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const activeClsId = classroomId || targetClassroomId;
    if (!activeClsId) {
      setError('Please choose a classroom first.');
      return;
    }
    if (title.trim().length < 2) {
      setError('Please enter a title for this resource.');
      return;
    }

    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const payload: Record<string, unknown> = {
        title: title.trim(),
        description: description.trim(),
        category,
        resourceType,
        pinned,
      };

      if (resourceType === 'file') {
        if (!selectedFile) {
          setError('Please pick a file to upload (PDF, PPT, DOC, Image, CSV, or TXT).');
          setSubmitting(false);
          return;
        }
        if (selectedFile.size > 15 * 1024 * 1024) {
          setError('File exceeds the 15 MB limit.');
          setSubmitting(false);
          return;
        }
        payload.fileName = selectedFile.name;
        payload.fileMime = selectedFile.type || '';
        payload.dataBase64 = await fileToBase64(selectedFile);
      } else if (resourceType === 'link') {
        if (!externalUrl.trim()) {
          setError('Please paste an http:// or https:// link.');
          setSubmitting(false);
          return;
        }
        payload.externalUrl = externalUrl.trim();
      } else {
        if (noteContent.trim().length < 5) {
          setError('Please enter study note content (at least 5 characters).');
          setSubmitting(false);
          return;
        }
        payload.noteContent = noteContent.trim();
      }

      await apiFetch(`/api/classrooms/${encodeURIComponent(activeClsId)}/resources`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      resetForm();
      setShowForm(false);
      setNotice('Resource saved to the classroom database and shared with students.');
      await loadResources();
    } catch (err: any) {
      setError(err?.message || 'Could not save resource.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTogglePin = async (res: ClassroomResource) => {
    try {
      await apiFetch(
        `/api/classrooms/${encodeURIComponent(res.classroomId)}/resources/${encodeURIComponent(res.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ pinned: !res.pinned }),
        }
      );
      await loadResources();
    } catch (err: any) {
      setError(err?.message || 'Could not update pin status.');
    }
  };

  const handleDelete = async (res: ClassroomResource) => {
    try {
      await apiFetch(
        `/api/classrooms/${encodeURIComponent(res.classroomId)}/resources/${encodeURIComponent(res.id)}`,
        { method: 'DELETE' }
      );
      setNotice(`Removed "${res.title}".`);
      await loadResources();
    } catch (err: any) {
      setError(err?.message || 'Could not delete resource.');
    }
  };

  const filteredResources = useMemo(() => {
    const q = search.trim().toLowerCase();
    return resources.filter((r) => {
      if (variant === 'library' && classroomFilter !== 'all' && r.classroomId !== classroomFilter) {
        return false;
      }
      if (categoryFilter !== 'all' && r.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.fileName.toLowerCase().includes(q) ||
        r.uploadedByName.toLowerCase().includes(q) ||
        (r.classroomTitle || '').toLowerCase().includes(q) ||
        (r.classroomSubject || '').toLowerCase().includes(q)
      );
    });
  }, [resources, variant, classroomFilter, categoryFilter, search]);

  const isStudio = variant === 'studio';

  return (
    <div
      className={
        isStudio
          ? 'flex flex-1 flex-col overflow-hidden text-xs'
          : 'space-y-5'
      }
    >
      {/* Header */}
      <div
        className={
          isStudio
            ? 'flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2.5 dark:border-slate-800'
            : 'flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900'
        }
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <FolderOpen className={isStudio ? 'h-4 w-4 text-blue-600' : 'h-5 w-5 text-blue-600'} />
            <h2
              className={
                isStudio
                  ? 'truncate text-xs font-bold text-slate-900 dark:text-white'
                  : 'font-display text-lg font-bold text-slate-900 dark:text-white'
              }
            >
              {isStudio ? 'Learning Resources' : 'Classroom Learning Resources'}
            </h2>
          </div>
          {!isStudio && (
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {canManage
                ? 'Upload files, share study links, or post revision notes saved to the database for your students to access anytime.'
                : 'Access lecture notes, slides, worksheets, links, and revision sheets shared by your teachers in Classroom Studio.'}
            </p>
          )}
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => {
              setShowForm((v) => !v);
              setError('');
              setNotice('');
            }}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg font-semibold transition ${
              showForm
                ? 'border border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                : 'bg-blue-600 text-white hover:bg-blue-700'
            } ${isStudio ? 'px-2.5 py-1.5 text-[11px]' : 'px-3.5 py-2 text-xs'}`}
          >
            {showForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {showForm ? 'Cancel' : isStudio ? 'Share' : 'Upload / Share Resource'}
          </button>
        )}
      </div>

      {/* Main Scroll Area (Studio) or Body (Library) */}
      <div className={isStudio ? 'flex-1 space-y-3 overflow-y-auto p-3' : 'space-y-4'}>
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </div>
        )}
        {notice && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {/* Teacher Upload / Share Form */}
        {canManage && showForm && (
          <form
            onSubmit={handleSubmit}
            className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-3.5 dark:border-blue-900/60 dark:bg-blue-950/20"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                Share Resource {classroomTitle ? `to ${classroomTitle}` : ''}
              </span>
              <span className="text-[10px] font-medium text-blue-700 dark:text-blue-300">
                Saved for students
              </span>
            </div>

            {!classroomId && classrooms.length > 0 && (
              <div>
                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  Target Classroom
                </label>
                <select
                  value={targetClassroomId}
                  onChange={(e) => setTargetClassroomId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  {classrooms.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({c.roomCode})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Resource Type Switcher */}
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'file', label: 'Upload File', icon: Upload },
                  { id: 'link', label: 'Share Link', icon: Link2 },
                  { id: 'note', label: 'Study Note', icon: StickyNote },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = resourceType === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setResourceType(item.id)}
                    className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                      active
                        ? 'border-slate-900 bg-slate-900 text-white dark:border-blue-600 dark:bg-blue-600'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <div className={isStudio ? 'sm:col-span-2' : ''}>
                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Chapter 4 Algebra Notes"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className={isStudio ? 'sm:col-span-2' : ''}>
                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ResourceCategory)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {resourceType === 'file' && (
              <div>
                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  File (PDF, PPT/PPTX, DOC/DOCX, XLS/XLSX, Images, TXT, CSV — max 15 MB)
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <Upload className="h-3.5 w-3.5 text-blue-600" />
                    <span>{selectedFile ? 'Change File' : 'Choose File'}</span>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.gif,.txt,.csv"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        setSelectedFile(f);
                        if (f && !title.trim()) {
                          setTitle(f.name.replace(/\.[^.]+$/, ''));
                        }
                      }}
                      className="hidden"
                    />
                  </label>
                  {selectedFile && (
                    <span className="truncate text-[11px] text-slate-600 dark:text-slate-300">
                      {selectedFile.name} ({formatBytes(selectedFile.size)})
                    </span>
                  )}
                </div>
              </div>
            )}

            {resourceType === 'link' && (
              <div>
                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  Resource URL (https://...)
                </label>
                <input
                  type="url"
                  required
                  value={externalUrl}
                  onChange={(e) => setExternalUrl(e.target.value)}
                  placeholder="https://drive.google.com/... or https://..."
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            )}

            {resourceType === 'note' && (
              <div>
                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  Study Note / Key Formulas
                </label>
                <textarea
                  rows={4}
                  required
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder="Write summary points, key equations, or exam tips for students to review later..."
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                Short Description (Optional)
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Helpful context or study instructions..."
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={pinned}
                  onChange={(e) => setPinned(e.target.checked)}
                />
                Pin to top for students
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600"
              >
                <Upload className="h-3.5 w-3.5" />
                {submitting ? 'Saving...' : 'Save & Share'}
              </button>
            </div>
          </form>
        )}

        {/* Search & Category / Classroom Filters */}
        <div className={isStudio ? 'space-y-2' : 'flex flex-wrap items-center gap-2.5'}>
          <div className="relative flex-1 min-w-[160px]">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search resources..."
              className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-2.5 pl-8 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div className={isStudio ? 'grid grid-cols-1 gap-2' : 'flex flex-wrap items-center gap-2'}>
            {variant === 'library' && classrooms.length > 0 && (
              <select
                value={classroomFilter}
                onChange={(e) => setClassroomFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="all">All Classrooms</option>
                {classrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            )}

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="all">All Categories</option>
              {CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Resource List */}
        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
            Loading learning resources...
          </div>
        ) : filteredResources.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
            <FolderOpen className="mx-auto mb-2 h-6 w-6 text-slate-400" />
            <p className="font-semibold text-slate-700 dark:text-slate-200">
              {resources.length === 0
                ? 'No learning resources shared yet'
                : 'No resources match your filter'}
            </p>
            <p className="mt-1">
              {canManage
                ? 'Click Share above to upload PDFs, slides, worksheets, web links, or revision notes.'
                : 'Resources uploaded by your teacher in Classroom Studio will stay saved here for you anytime.'}
            </p>
          </div>
        ) : (
          <div className={isStudio ? 'space-y-2.5' : 'grid gap-3.5 md:grid-cols-2'}>
            {filteredResources.map((res) => {
              const Icon = getCategoryIcon(res.category, res.resourceType);
              const isExpanded = expandedNoteId === res.id;
              return (
                <div
                  key={res.id}
                  className={`rounded-xl border p-3 transition ${
                    res.pinned
                      ? 'border-amber-200 bg-amber-50/40 dark:border-amber-900/50 dark:bg-amber-950/15'
                      : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {res.pinned && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
                              <Pin className="h-2.5 w-2.5" />
                              Pinned
                            </span>
                          )}
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            {res.category}
                          </span>
                          {variant === 'library' && res.classroomTitle && (
                            <span className="truncate text-[10px] font-medium text-blue-600 dark:text-blue-400">
                              · {res.classroomTitle}
                            </span>
                          )}
                        </div>
                        <h3 className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                          {res.title}
                        </h3>
                        {res.description && (
                          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                            {res.description}
                          </p>
                        )}
                        <p className="mt-1 text-[10px] text-slate-500">
                          By {res.uploadedByName} · {new Date(res.createdAt).toLocaleDateString()}
                          {res.fileSizeBytes > 0 ? ` · ${formatBytes(res.fileSizeBytes)}` : ''}
                        </p>
                      </div>
                    </div>

                    {canManage && (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleTogglePin(res)}
                          title={res.pinned ? 'Unpin resource' : 'Pin resource to top'}
                          className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-amber-600 dark:hover:bg-slate-800"
                        >
                          {res.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(res)}
                          title="Delete resource"
                          className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Expanded Study Note Content */}
                  {res.resourceType === 'note' && isExpanded && (
                    <div className="mt-2.5 whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px] leading-relaxed text-slate-800 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200">
                      {res.noteContent}
                    </div>
                  )}

                  {/* Resource Action Row */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2 dark:border-slate-800">
                    {res.resourceType === 'file' && res.fileUrl && (
                      <>
                        <a
                          href={res.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-blue-600"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Open
                        </a>
                        <a
                          href={`${res.fileUrl}?download=1`}
                          download={res.fileName || undefined}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Download className="h-3 w-3" />
                          Download
                        </a>
                      </>
                    )}

                    {res.resourceType === 'link' && res.externalUrl && (
                      <a
                        href={res.externalUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-blue-600"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Open Link
                      </a>
                    )}

                    {res.resourceType === 'note' && (
                      <button
                        type="button"
                        onClick={() => setExpandedNoteId(isExpanded ? null : res.id)}
                        className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-blue-600"
                      >
                        <BookOpen className="h-3 w-3" />
                        {isExpanded ? 'Hide Note' : 'Read Study Note'}
                      </button>
                    )}

                    {isStudio && canManage && onInsertToBoard && (
                      <button
                        type="button"
                        onClick={() => {
                          const lines: string[] = [];
                          if (res.description) lines.push(res.description);
                          if (res.resourceType === 'note' && res.noteContent) {
                            lines.push(...res.noteContent.split('\n').slice(0, 6));
                          } else if (res.resourceType === 'link' && res.externalUrl) {
                            lines.push(`Link: ${res.externalUrl}`);
                          } else if (res.fileName) {
                            lines.push(`File: ${res.fileName} (See Resources panel)`);
                          }
                          onInsertToBoard(`RESOURCE: ${res.title}`, lines);
                        }}
                        className="ml-auto inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
                      >
                        Pin to Board
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {isStudio && !canManage && resources.length > 0 && (
          <p className="rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
            All shared resources are stored in your classroom library and remain accessible anytime from your Student Dashboard.
          </p>
        )}
      </div>
    </div>
  );
};
