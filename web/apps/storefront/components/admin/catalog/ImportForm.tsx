'use client';

import { startTransition, useActionState, useId, useState } from 'react';

import { importAction, type ImportState } from '../../../lib/admin/catalog/actions';
import { CATALOG_FORM_ERRORS, IMPORT_COPY } from '../../../lib/admin/catalog/copy';
import { IMPORT_COLUMNS, MAX_IMPORT_BYTES } from '../../../lib/admin/catalog/rules';

const IDLE_IMPORT: ImportState = { status: 'idle' };

const fill = (template: string, values: Record<string, string | number>): string =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.replace(`{${key}}`, String(value)),
    template,
  );

function Report({
  state,
  onApply,
  pending,
}: {
  state: Extract<ImportState, { status: 'report' }>;
  onApply: () => void;
  pending: boolean;
}) {
  if (state.applied) {
    return (
      <p
        role="status"
        className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-800"
      >
        {fill(IMPORT_COPY.applied, {
          products: state.productsCreated,
          variants: state.variantsCreated,
        })}
      </p>
    );
  }
  if (state.issues.length > 0) {
    return (
      <div
        role="alert"
        className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
      >
        <p className="font-semibold">
          {fill(IMPORT_COPY.checkedIssues, { count: state.issues.length })}
        </p>
        <ul className="max-h-80 space-y-1 overflow-y-auto">
          {state.issues.map((issue) => (
            <li key={`${issue.line}-${issue.column ?? ''}-${issue.message}`}>
              <span className="font-semibold">
                {issue.column
                  ? fill(IMPORT_COPY.issueColumn, { line: issue.line, column: issue.column })
                  : fill(IMPORT_COPY.issue, { line: issue.line })}
              </span>
              : {issue.message}
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <p
        role="status"
        className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-800"
      >
        {fill(IMPORT_COPY.checkedOk, {
          rows: state.totalRows,
          products: state.productsCreated,
          variants: state.variantsCreated,
        })}
      </p>
      <button
        type="button"
        onClick={onApply}
        disabled={pending}
        className="inline-flex min-h-11 items-center rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-light disabled:opacity-50"
      >
        {pending ? IMPORT_COPY.applying : fill(IMPORT_COPY.apply, { count: state.totalRows })}
      </button>
    </div>
  );
}

/**
 * A spreadsheet of products, checked first and imported only when every row is right. The file
 * is read in the browser and sent as text; the check and the import both run in the API.
 */
export function ImportForm() {
  const [state, action, pending] = useActionState(importAction, IDLE_IMPORT);
  const [csv, setCsv] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);
  const id = useId();

  const send = (mode: 'check' | 'apply', text: string) => {
    const form = new FormData();
    form.set('csv', text);
    form.set('mode', mode);
    startTransition(() => action(form));
  };

  const readFile = async (file: File | undefined) => {
    setFileError(null);
    if (!file) {
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setFileError(CATALOG_FORM_ERRORS.csvLarge);
      return;
    }
    setCsv(await file.text());
  };

  const error = fileError ?? (state.status === 'error' ? state.message : null);

  return (
    <div className="space-y-4">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          send('check', csv);
        }}
        noValidate
        className="space-y-4"
      >
        <p className="text-xs text-subtle">
          {fill(IMPORT_COPY.columns, { columns: IMPORT_COLUMNS.join(', ') })}
        </p>
        <div>
          <label htmlFor={`${id}-file`} className="mb-1.5 block text-sm font-semibold text-ink">
            {IMPORT_COPY.file}
          </label>
          <input
            id={`${id}-file`}
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => void readFile(event.target.files?.[0])}
            className="block min-h-11 w-full rounded-xl border border-border bg-white px-3 py-2 text-sm text-ink file:mr-3 file:rounded-lg file:border-0 file:bg-warm file:px-3 file:py-2 file:font-semibold file:text-ink"
          />
        </div>
        <div>
          <label htmlFor={`${id}-csv`} className="mb-1.5 block text-sm font-semibold text-ink">
            {IMPORT_COPY.paste}
          </label>
          <textarea
            id={`${id}-csv`}
            value={csv}
            onChange={(event) => setCsv(event.target.value)}
            rows={8}
            dir="ltr"
            spellCheck={false}
            className="w-full resize-y rounded-xl border border-border bg-white px-4 py-2.5 font-mono text-sm text-ink focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/30"
          />
        </div>
        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
          >
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={pending}
          className="inline-flex min-h-11 items-center rounded-xl border border-border bg-white px-5 text-sm font-semibold text-ink transition hover:border-brand hover:text-brand disabled:opacity-50"
        >
          {pending ? IMPORT_COPY.checking : IMPORT_COPY.check}
        </button>
      </form>
      {state.status === 'report' ? (
        <Report state={state} pending={pending} onApply={() => send('apply', state.csv)} />
      ) : null}
    </div>
  );
}
