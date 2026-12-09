import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  Eye,
  FilePlus2,
  GripVertical,
  Printer,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, downloadCsvFile } from '../lib/api';
import { ConfirmModal } from './ConfirmModal';
import type {
  CustomForm,
  CustomFormField,
  FormFieldType,
  FormSubmission,
  UserRole,
} from '../types';

const FIELD_TYPES: { type: FormFieldType; label: string }[] = [
  { type: 'short_text', label: 'Short Text' },
  { type: 'long_text', label: 'Long Text' },
  { type: 'email', label: 'Email' },
  { type: 'phone', label: 'Phone Number' },
  { type: 'date', label: 'Date' },
  { type: 'number', label: 'Number' },
  { type: 'dropdown', label: 'Dropdown' },
  { type: 'multiple_choice', label: 'Multiple Choice' },
  { type: 'checkboxes', label: 'Checkboxes' },
  { type: 'file_upload', label: 'File Upload' },
  { type: 'document_upload', label: 'Document Upload' },
  { type: 'address', label: 'Address' },
];

export const FormBuilder: React.FC = () => {
  const [forms, setForms] = useState<CustomForm[]>([]);
  const [submissions, setSubmissions] = useState<FormSubmission[]>([]);
  const [activeTab, setActiveTab] = useState<'forms' | 'submissions'>('forms');
  const [editing, setEditing] = useState<CustomForm | null>(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<CustomForm | null>(null);
  const [copiedId, setCopiedId] = useState('');
  const [filterFormId, setFilterFormId] = useState('all');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [latestInviteUrl, setLatestInviteUrl] = useState('');

  const loadAll = async () => {
    try {
      const [fRes, sRes] = await Promise.all([
        apiFetch<{ forms: CustomForm[] }>('/api/founder/forms'),
        apiFetch<{ submissions: FormSubmission[] }>('/api/founder/submissions'),
      ]);
      setForms(fRes.forms || []);
      setSubmissions(sRes.submissions || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load forms.');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const startNewForm = () => {
    setPreviewMode(false);
    setEditing({
      id: '',
      slug: '',
      title: 'New Registration Form',
      description: 'Complete the details below to apply.',
      category: 'general',
      targetRole: 'none',
      accentColor: '#1D4ED8',
      published: true,
      fields: [
        {
          id: `fld_${Date.now()}_1`,
          type: 'short_text',
          label: 'Full Name',
          placeholder: 'Enter your full name',
          required: true,
        },
        {
          id: `fld_${Date.now()}_2`,
          type: 'email',
          label: 'Email Address',
          placeholder: 'name@example.com',
          required: true,
        },
      ],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  };

  const addField = (type: FormFieldType) => {
    if (!editing) return;
    const meta = FIELD_TYPES.find((t) => t.type === type);
    const hasOpts = type === 'dropdown' || type === 'multiple_choice' || type === 'checkboxes';
    const nextField: CustomFormField = {
      id: `fld_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      type,
      label: meta?.label || 'Field',
      placeholder: '',
      required: false,
      options: hasOpts ? ['Option 1', 'Option 2'] : undefined,
    };
    setEditing({ ...editing, fields: [...editing.fields, nextField] });
  };

  const updateField = (idx: number, patch: Partial<CustomFormField>) => {
    if (!editing) return;
    const next = [...editing.fields];
    next[idx] = { ...next[idx], ...patch };
    setEditing({ ...editing, fields: next });
  };

  const removeField = (idx: number) => {
    if (!editing) return;
    setEditing({ ...editing, fields: editing.fields.filter((_, i) => i !== idx) });
  };

  const moveField = (from: number, to: number) => {
    if (!editing || to < 0 || to >= editing.fields.length) return;
    const next = [...editing.fields];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    setEditing({ ...editing, fields: next });
  };

  const saveForm = async () => {
    if (!editing || !editing.title.trim()) return;
    setSaving(true);
    setError('');
    try {
      if (editing.id) {
        await apiFetch(`/api/founder/forms/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(editing),
        });
        setNotice('Form updated and live.');
      } else {
        await apiFetch('/api/founder/forms', {
          method: 'POST',
          body: JSON.stringify(editing),
        });
        setNotice('New form created and published.');
      }
      setEditing(null);
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Could not save form.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDeleteForm = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/founder/forms/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      setNotice('Form deleted.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Delete failed.');
    }
  };

  const copyShareLink = (slug: string, id: string) => {
    const url = `${window.location.origin}/?form=${encodeURIComponent(slug)}`;
    navigator.clipboard.writeText(url).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(''), 2000);
  };

  const handleReviewSubmission = async (
    sub: FormSubmission,
    status: 'approved' | 'rejected' | 'info_requested'
  ) => {
    setError('');
    try {
      const res = await apiFetch<{ inviteUrl?: string }>(`/api/founder/submissions/${sub.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          reviewerNotes: reviewNotes[sub.id] || sub.reviewerNotes || '',
        }),
      });
      if (res.inviteUrl) {
        setLatestInviteUrl(`${window.location.origin}${res.inviteUrl}`);
      }
      setNotice(
        status === 'approved'
          ? `Approved ${sub.applicantName}. Account created with a one-time setup link.`
          : status === 'rejected'
          ? `Rejected ${sub.applicantName}'s submission.`
          : `Requested additional info from ${sub.applicantName}.`
      );
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Review update failed.');
    }
  };

  const visibleSubmissions = submissions.filter((s) =>
    filterFormId === 'all' ? true : s.formId === filterFormId
  );

  const exportSubmissionsCsv = () => {
    downloadCsvFile(
      `edu-by-deenjourney-form-submissions.csv`,
      ['Date', 'Form', 'Applicant', 'Email', 'Status', 'Answers', 'Reviewer Notes'],
      visibleSubmissions.map((s) => [
        new Date(s.createdAt).toLocaleString(),
        s.formTitle || s.formId,
        s.applicantName,
        s.applicantEmail,
        s.status,
        JSON.stringify(s.answers),
        s.reviewerNotes || '',
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Custom Form Builder & Submissions
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Build Institute, Teacher, Student, Employee, or Enquiry forms with custom fields, live links, and one-click approval.
          </p>
        </div>
        <div className="flex items-center gap-2 no-print">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => {
                setActiveTab('forms');
                setEditing(null);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                activeTab === 'forms'
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Forms ({forms.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('submissions');
                setEditing(null);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                activeTab === 'submissions'
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Submissions ({submissions.length})
            </button>
          </div>
          {!editing && (
            <button
              type="button"
              onClick={startNewForm}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-blue-600"
            >
              <FilePlus2 className="h-4 w-4" />
              New Form
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {latestInviteUrl && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
          <div>
            <p className="font-semibold">One-Time Account Activation Link Generated</p>
            <p className="mt-0.5 font-mono break-all">{latestInviteUrl}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(latestInviteUrl).catch(() => {});
                setNotice('Activation link copied to clipboard.');
              }}
              className="rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700"
            >
              Copy Invite Link
            </button>
            <button type="button" onClick={() => setLatestInviteUrl('')}>
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* FORM EDITOR */}
      {editing ? (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Palette */}
          <div className="space-y-4 lg:col-span-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Form Settings
              </h3>
              <div className="mt-3 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Form Title
                  </label>
                  <input
                    type="text"
                    value={editing.title}
                    onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Description
                  </label>
                  <textarea
                    rows={2}
                    value={editing.description}
                    onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Category
                    </label>
                    <select
                      value={editing.category}
                      onChange={(e) => setEditing({ ...editing, category: e.target.value as any })}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="institute">Institute Registration</option>
                      <option value="teacher">Teacher Registration</option>
                      <option value="student">Student Admission</option>
                      <option value="employee">Employee Hiring</option>
                      <option value="enquiry">Public Enquiry</option>
                      <option value="general">General Form</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Auto-Create Role
                    </label>
                    <select
                      value={editing.targetRole}
                      onChange={(e) =>
                        setEditing({ ...editing, targetRole: e.target.value as UserRole | 'none' })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="none">None (Info Only)</option>
                      <option value="institute">Institute Admin</option>
                      <option value="teacher">Teacher</option>
                      <option value="student">Student</option>
                    </select>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                    Accent Color
                    <input
                      type="color"
                      value={editing.accentColor || '#1D4ED8'}
                      onChange={(e) => setEditing({ ...editing, accentColor: e.target.value })}
                      className="h-6 w-8 cursor-pointer rounded border border-slate-300"
                    />
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={editing.published}
                      onChange={(e) => setEditing({ ...editing, published: e.target.checked })}
                    />
                    Published Publicly
                  </label>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Add Field (12 Types)
              </h3>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {FIELD_TYPES.map((ft) => (
                  <button
                    key={ft.type}
                    type="button"
                    onClick={() => addField(ft.type)}
                    className="rounded-lg border border-slate-200 px-2.5 py-2 text-left text-xs font-medium text-slate-700 transition hover:border-blue-400 hover:bg-blue-50/50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    + {ft.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Canvas / Preview */}
          <div className="space-y-4 lg:col-span-8">
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewMode((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  <Eye className="h-3.5 w-3.5" />
                  {previewMode ? 'Back to Editor' : 'Preview Form'}
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={saveForm}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'Saving...' : 'Save & Publish'}
                </button>
              </div>
            </div>

            {previewMode ? (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="h-2 w-full" style={{ backgroundColor: editing.accentColor }} />
                <div className="space-y-4 p-6">
                  <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                    {editing.title}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    {editing.description}
                  </p>
                  {editing.fields.map((f) => (
                    <div key={f.id}>
                      <label className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                        {f.label} {f.required && <span className="text-rose-600">*</span>}
                      </label>
                      <input
                        disabled
                        placeholder={f.placeholder || `[${f.type.replace('_', ' ')}]`}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {editing.fields.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900">
                    Click any field type on the left to add it to this form.
                  </div>
                ) : (
                  editing.fields.map((field, idx) => {
                    const needsOptions =
                      field.type === 'dropdown' ||
                      field.type === 'multiple_choice' ||
                      field.type === 'checkboxes';
                    return (
                      <div
                        key={field.id}
                        draggable
                        onDragStart={() => setDragIndex(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (dragIndex !== null && dragIndex !== idx) {
                            moveField(dragIndex, idx);
                          }
                          setDragIndex(null);
                        }}
                        className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                            <GripVertical className="h-4 w-4 cursor-grab text-slate-400" />
                            <span>{field.type.replace('_', ' ')}</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => moveField(idx, idx - 1)}
                              disabled={idx === 0}
                              className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                              title="Move up"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveField(idx, idx + 1)}
                              disabled={idx === editing.fields.length - 1}
                              className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                              title="Move down"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeField(idx)}
                              className="rounded p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              title="Delete field"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <input
                            type="text"
                            value={field.label}
                            onChange={(e) => updateField(idx, { label: e.target.value })}
                            placeholder="Field Label"
                            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          />
                          <input
                            type="text"
                            value={field.placeholder || ''}
                            onChange={(e) => updateField(idx, { placeholder: e.target.value })}
                            placeholder="Placeholder / Help text"
                            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          />
                        </div>

                        {needsOptions && (
                          <div className="mt-3">
                            <label className="block text-xs text-slate-500">
                              Options (comma-separated)
                            </label>
                            <input
                              type="text"
                              value={(field.options || []).join(', ')}
                              onChange={(e) =>
                                updateField(idx, {
                                  options: e.target.value
                                    .split(',')
                                    .map((s) => s.trim())
                                    .filter(Boolean),
                                })
                              }
                              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            />
                          </div>
                        )}

                        <div className="mt-3 flex flex-wrap items-center gap-4 text-xs">
                          <label className="flex cursor-pointer items-center gap-1.5 text-slate-700 dark:text-slate-300">
                            <input
                              type="checkbox"
                              checked={field.required}
                              onChange={(e) => updateField(idx, { required: e.target.checked })}
                            />
                            Required field
                          </label>
                          <input
                            type="text"
                            value={field.validationRegex || ''}
                            onChange={(e) => updateField(idx, { validationRegex: e.target.value })}
                            placeholder="Optional regex (e.g. ^[0-9]{10}$)"
                            className="flex-1 min-w-44 rounded-md border border-slate-200 px-2.5 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      ) : activeTab === 'forms' ? (
        <div className="grid gap-4 md:grid-cols-2">
          {forms.map((form) => (
            <div
              key={form.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: form.accentColor || '#1D4ED8' }}
                      />
                      <span className="capitalize">{form.category}</span>
                      <span>·</span>
                      <span>{form.published ? 'Published' : 'Draft'}</span>
                    </div>
                    <h3 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
                      {form.title}
                    </h3>
                  </div>
                  <span className="font-mono text-xs text-slate-500">
                    {form.submissionCount || 0} resp
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                  {form.description}
                </p>
                <p className="mt-2 font-mono text-[11px] text-slate-400">
                  /?form={form.slug} · {form.fields.length} fields
                  {form.targetRole !== 'none' ? ` · Auto-creates ${form.targetRole}` : ''}
                </p>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => copyShareLink(form.slug, form.id)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  {copiedId === form.id ? (
                    <>
                      <Check className="h-3.5 w-3.5" /> Link Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy Public Link
                    </>
                  )}
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(form);
                      setPreviewMode(false);
                    }}
                    className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    Edit Form
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(form)}
                    className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:hover:bg-rose-950/40"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 no-print">
            <select
              value={filterFormId}
              onChange={(e) => setFilterFormId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="all">All Forms</option>
              {forms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.title}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={exportSubmissionsCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Download className="h-3.5 w-3.5" /> Export Excel (CSV)
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Printer className="h-3.5 w-3.5" /> Print / PDF
              </button>
            </div>
          </div>

          {visibleSubmissions.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              No submissions received yet. Share a form link to start collecting applications.
            </div>
          ) : (
            <div className="space-y-4">
              {visibleSubmissions.map((sub) => (
                <div
                  key={sub.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                        {sub.formTitle}
                      </p>
                      <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {sub.applicantName}
                      </h4>
                      <p className="text-xs text-slate-500">
                        {sub.applicantEmail} · {new Date(sub.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-semibold uppercase ${
                        sub.status === 'approved'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : sub.status === 'rejected'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {sub.status.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="mt-3 grid gap-2 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-2 dark:bg-slate-800">
                    {Object.entries(sub.answers || {}).map(([k, v]) => (
                      <div key={k}>
                        <span className="font-medium text-slate-500 dark:text-slate-400">{k}: </span>
                        <span className="text-slate-800 dark:text-slate-200">
                          {Array.isArray(v) ? v.join(', ') : String(v)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {sub.files && sub.files.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-3">
                      {sub.files.map((fl, i) => (
                        <a
                          key={i}
                          href={fl.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                        >
                          Attachment: {fl.fileName}
                        </a>
                      ))}
                    </div>
                  )}

                  {sub.inviteToken && (
                    <p className="mt-2 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                      Invite Link: {window.location.origin}/?invite={sub.inviteToken}
                    </p>
                  )}

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 no-print dark:border-slate-800">
                    <input
                      type="text"
                      value={reviewNotes[sub.id] ?? sub.reviewerNotes ?? ''}
                      onChange={(e) =>
                        setReviewNotes((prev) => ({ ...prev, [sub.id]: e.target.value }))
                      }
                      placeholder="Reviewer notes or info request..."
                      className="flex-1 min-w-44 rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => handleReviewSubmission(sub, 'approved')}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReviewSubmission(sub, 'info_requested')}
                      className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-300"
                    >
                      Request Info
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReviewSubmission(sub, 'rejected')}
                      className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Custom Form?"
        message={`This permanently removes "${deleteTarget?.title}" and all collected responses.`}
        confirmLabel="Delete Form"
        danger
        onConfirm={confirmDeleteForm}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
