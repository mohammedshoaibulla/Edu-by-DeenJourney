import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Upload } from 'lucide-react';
import { apiFetch, fileToBase64 } from '../lib/api';
import { BrandLogo } from './BrandLogo';
import type { CustomForm, CustomFormField } from '../types';

interface PublicFormPageProps {
  slug: string;
  onBackHome: () => void;
}

export const PublicFormPage: React.FC<PublicFormPageProps> = ({ slug, onBackHome }) => {
  const [form, setForm] = useState<CustomForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [answers, setAnswers] = useState<Record<string, string | string[]>>({});
  const [files, setFiles] = useState<
    Record<string, { fieldId: string; fieldLabel: string; fileName: string; dataBase64: string }>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [submittedId, setSubmittedId] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    apiFetch<{ form: CustomForm }>(`/api/public/forms/${encodeURIComponent(slug)}`)
      .then((res) => setForm(res.form))
      .catch((err) => setError(err?.message || 'Form not found or unpublished.'))
      .finally(() => setLoading(false));
  }, [slug]);

  const setFieldValue = (fieldId: string, val: string | string[]) => {
    setAnswers((prev) => ({ ...prev, [fieldId]: val }));
  };

  const toggleCheckbox = (fieldId: string, option: string) => {
    const current = Array.isArray(answers[fieldId]) ? (answers[fieldId] as string[]) : [];
    const next = current.includes(option)
      ? current.filter((v) => v !== option)
      : [...current, option];
    setFieldValue(fieldId, next);
  };

  const handleFileChange = async (field: CustomFormField, file: File | undefined) => {
    if (!file) return;
    try {
      const dataBase64 = await fileToBase64(file);
      setFiles((prev) => ({
        ...prev,
        [field.id]: {
          fieldId: field.id,
          fieldLabel: field.label,
          fileName: file.name,
          dataBase64,
        },
      }));
      setFieldValue(field.id, file.name);
    } catch {
      setError('Unable to read selected file.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setError('');

    // Validate custom regex rules if configured
    for (const field of form.fields) {
      if (field.validationRegex && typeof answers[field.id] === 'string' && answers[field.id]) {
        try {
          const re = new RegExp(field.validationRegex);
          if (!re.test(String(answers[field.id]))) {
            setError(field.validationHint || `Invalid format for "${field.label}".`);
            return;
          }
        } catch {
          // ignore malformed regex
        }
      }
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ submissionId: string }>(
        `/api/public/forms/${encodeURIComponent(slug)}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({
            answers,
            files: Object.values(files),
          }),
        }
      );
      setSubmittedId(res.submissionId);
    } catch (err: any) {
      setError(err?.message || 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10 dark:bg-slate-950">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to EDU by DeenJourney
          </button>
          <BrandLogo size="xs" />
        </div>

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
            Loading form...
          </div>
        ) : !form ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
            <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Form Unavailable
            </p>
            <p className="mt-1 text-sm text-slate-500">{error}</p>
          </div>
        ) : submittedId ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
            <h1 className="mt-4 text-xl font-semibold text-slate-900 dark:text-slate-100">
              Application Received
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Thank you for completing <strong>{form.title}</strong>. Our Founder & Admin team will review your submission shortly.
            </p>
            <p className="mt-3 font-mono text-xs text-slate-400">Reference ID: {submittedId}</p>
            <button
              type="button"
              onClick={onBackHome}
              className="mt-6 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 dark:bg-blue-600"
            >
              Return to EDU by DeenJourney Home
            </button>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="h-2 w-full" style={{ backgroundColor: form.accentColor || '#1D4ED8' }} />
            <div className="p-6 sm:p-8">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                EDU by DeenJourney Official Form · {form.category}
              </p>
              <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
                {form.title}
              </h1>
              {form.description && (
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                  {form.description}
                </p>
              )}

              {error && (
                <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-6 space-y-5">
                {form.fields.map((field) => (
                  <div key={field.id}>
                    <label className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                      {field.label}
                      {field.required && <span className="ml-1 text-rose-600">*</span>}
                    </label>

                    {field.type === 'long_text' || field.type === 'address' ? (
                      <textarea
                        rows={3}
                        required={field.required}
                        placeholder={field.placeholder}
                        value={String(answers[field.id] || '')}
                        onChange={(e) => setFieldValue(field.id, e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    ) : field.type === 'dropdown' ? (
                      <select
                        required={field.required}
                        value={String(answers[field.id] || '')}
                        onChange={(e) => setFieldValue(field.id, e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <option value="">Select an option...</option>
                        {(field.options || []).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : field.type === 'multiple_choice' ? (
                      <div className="mt-2 space-y-2">
                        {(field.options || []).map((opt) => (
                          <label
                            key={opt}
                            className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300"
                          >
                            <input
                              type="radio"
                              name={field.id}
                              required={field.required}
                              checked={answers[field.id] === opt}
                              onChange={() => setFieldValue(field.id, opt)}
                            />
                            {opt}
                          </label>
                        ))}
                      </div>
                    ) : field.type === 'checkboxes' ? (
                      <div className="mt-2 space-y-2">
                        {(field.options || []).map((opt) => {
                          const selected = Array.isArray(answers[field.id])
                            ? (answers[field.id] as string[]).includes(opt)
                            : false;
                          return (
                            <label
                              key={opt}
                              className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300"
                            >
                              <input
                                type="checkbox"
                                checked={selected}
                                onChange={() => toggleCheckbox(field.id, opt)}
                              />
                              {opt}
                            </label>
                          );
                        })}
                      </div>
                    ) : field.type === 'file_upload' || field.type === 'document_upload' ? (
                      <div className="mt-1.5 flex items-center gap-3">
                        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300">
                          <Upload className="h-4 w-4" />
                          {files[field.id]?.fileName || 'Upload Document (PDF, Image, DOC)'}
                          <input
                            type="file"
                            className="hidden"
                            onChange={(e) => handleFileChange(field, e.target.files?.[0])}
                          />
                        </label>
                      </div>
                    ) : (
                      <input
                        type={
                          field.type === 'email'
                            ? 'email'
                            : field.type === 'phone'
                            ? 'tel'
                            : field.type === 'date'
                            ? 'date'
                            : field.type === 'number'
                            ? 'number'
                            : 'text'
                        }
                        required={field.required}
                        placeholder={field.placeholder}
                        value={String(answers[field.id] || '')}
                        onChange={(e) => setFieldValue(field.id, e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    )}
                    {field.validationHint && (
                      <p className="mt-1 text-xs text-slate-400">{field.validationHint}</p>
                    )}
                  </div>
                ))}

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded-lg px-5 py-3 text-sm font-semibold text-white transition hover:opacity-95 disabled:opacity-50"
                    style={{ backgroundColor: form.accentColor || '#1D4ED8' }}
                  >
                    {submitting ? 'Submitting...' : 'Submit Application'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
