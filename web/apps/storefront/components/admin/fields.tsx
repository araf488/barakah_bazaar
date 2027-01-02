import { type ReactNode, useId } from 'react';

import { FIELD, FIELD_LABEL } from '../fieldLayout';

// Labelled form controls for the admin's larger forms. Uncontrolled: a form submitted through
// `submitKeepingChoices` keeps what was typed, and a successful save redraws them from the
// saved values.

/** Without side padding: px-4 for what is typed in, px-3 for a select, which adds 4px of its own. */
export const CONTROL =
  'w-full rounded-xl border border-border bg-white text-base text-ink focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/30 aria-invalid:border-red-600';

interface Common {
  label: string;
  name: string;
  hint?: string | undefined;
  required?: boolean | undefined;
  className?: string | undefined;
}

function Labelled({
  id,
  label,
  hint,
  children,
  className,
}: Common & { id: string; children: ReactNode }) {
  return (
    <div className={className ? `${FIELD} ${className}` : FIELD}>
      <label htmlFor={id} className={FIELD_LABEL}>
        {label}
      </label>
      <div className="min-w-0">
        {children}
        {hint ? (
          <p id={`${id}-hint`} className="mt-1 text-xs text-subtle">
            {hint}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function AdminInput({
  defaultValue,
  maxLength,
  inputMode,
  dir,
  type = 'text',
  autoComplete,
  onChange,
  ...common
}: Common & {
  /**
   * `date`, `time` or `datetime-local` for the browser's own picker, `email` or `tel` for a
   * phone's keys for one.
   */
  type?: 'text' | 'email' | 'tel' | 'date' | 'time' | 'datetime-local' | undefined;
  defaultValue?: string | undefined;
  maxLength?: number | undefined;
  inputMode?: 'decimal' | 'numeric' | 'url' | undefined;
  dir?: 'ltr' | undefined;
  /** For what staff type about themselves, which their browser may fill in. */
  autoComplete?: 'name' | 'tel' | undefined;
  onChange?: ((value: string) => void) | undefined;
}) {
  const id = useId();
  return (
    <Labelled id={id} {...common}>
      <input
        id={id}
        type={type}
        name={common.name}
        defaultValue={defaultValue}
        maxLength={maxLength}
        inputMode={inputMode}
        dir={dir}
        required={common.required}
        autoComplete={autoComplete ?? 'off'}
        aria-describedby={common.hint ? `${id}-hint` : undefined}
        onChange={onChange ? (event) => onChange(event.target.value) : undefined}
        className={`${CONTROL} min-h-11 px-4`}
      />
    </Labelled>
  );
}

export function AdminTextArea({
  defaultValue,
  maxLength,
  rows = 4,
  ...common
}: Common & {
  defaultValue?: string | undefined;
  maxLength?: number | undefined;
  rows?: number | undefined;
}) {
  const id = useId();
  return (
    <Labelled id={id} {...common}>
      <textarea
        id={id}
        name={common.name}
        defaultValue={defaultValue}
        maxLength={maxLength}
        rows={rows}
        aria-describedby={common.hint ? `${id}-hint` : undefined}
        className={`${CONTROL} resize-y px-4 py-2.5`}
      />
    </Labelled>
  );
}

interface Option {
  value: string;
  label: string;
}

/** Options under a heading of their own. */
export interface OptionGroup {
  label: string;
  options: readonly Option[];
}

const optionOf = ({ value, label }: Option) => (
  <option key={value} value={value}>
    {label}
  </option>
);

export function AdminSelect({
  defaultValue,
  options,
  placeholder,
  onChange,
  ...common
}: Common & {
  defaultValue?: string | undefined;
  options: readonly (Option | OptionGroup)[];
  placeholder?: string | undefined;
  onChange?: ((value: string) => void) | undefined;
}) {
  const id = useId();
  return (
    <Labelled id={id} {...common}>
      <select
        id={id}
        name={common.name}
        defaultValue={defaultValue ?? ''}
        required={common.required}
        aria-describedby={common.hint ? `${id}-hint` : undefined}
        onChange={onChange ? (event) => onChange(event.target.value) : undefined}
        className={`${CONTROL} min-h-11 px-3`}
      >
        {placeholder ? <option value="">{placeholder}</option> : null}
        {options.map((option) =>
          'options' in option ? (
            <optgroup key={option.label} label={option.label}>
              {option.options.map(optionOf)}
            </optgroup>
          ) : (
            optionOf(option)
          ),
        )}
      </select>
    </Labelled>
  );
}

export function AdminCheckbox({
  label,
  name,
  value,
  defaultChecked,
  onChange,
}: {
  label: string;
  name: string;
  /** What it sends when ticked, for one of several under the same name. */
  value?: string | undefined;
  defaultChecked?: boolean | undefined;
  onChange?: ((checked: boolean) => void) | undefined;
}) {
  const id = useId();
  return (
    <label htmlFor={id} className="flex min-h-11 items-center gap-3 text-sm text-ink">
      <input
        id={id}
        type="checkbox"
        name={name}
        value={value}
        defaultChecked={defaultChecked}
        onChange={onChange ? (event) => onChange(event.target.checked) : undefined}
        className="size-5 shrink-0 accent-brand"
      />
      {label}
    </label>
  );
}

/** The primary submit for an admin form, showing its progress label while the action runs. */
export function AdminSubmit({
  label,
  pending,
  busy,
  name,
  value,
}: {
  label: string;
  pending: string;
  busy: boolean;
  name?: string | undefined;
  value?: string | undefined;
}) {
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={busy}
      className="inline-flex min-h-11 items-center rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-light disabled:opacity-50"
    >
      {busy ? pending : label}
    </button>
  );
}

/** The page's main way on, as a link or a button with an icon. */
export const PRIMARY_LINK =
  'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-light';

export const QUIET_BUTTON =
  'inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-white px-4 text-sm font-semibold text-ink transition hover:border-brand hover:text-brand';

export const DANGER_BUTTON =
  'inline-flex min-h-11 items-center rounded-xl border border-red-300 bg-white px-4 text-sm font-semibold text-red-800 transition hover:bg-red-50 disabled:opacity-50';
