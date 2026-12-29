'use client';

import { type ReactNode, startTransition, useActionState, useId, useRef, useState } from 'react';

import { IDLE, type StaffActionState } from '../../lib/admin/staffCall';
import { DANGER_BUTTON, QUIET_BUTTON } from './fields';
import { StaffNotice } from './StaffNotice';
import { useAnnounce } from './stock/NoticeArea';

export interface ConfirmStep {
  question: string;
  warning: string;
  button: string;
  keep: string;
}

interface ButtonProps {
  button: string;
  /** Names the button fully where several on a page say the same, as in a list. */
  buttonLabel?: string | undefined;
  pending: string;
  /** What is asked before it is sent. Without it, one press is enough. */
  confirm?: ConfirmStep | undefined;
  /** Nothing to send yet, as before a choice is made. */
  disabled?: boolean | undefined;
  /** Said by the `NoticeArea` around it once it is done. */
  done: string;
  action: (prev: StaffActionState, form: FormData) => Promise<StaffActionState>;
  /** What the action is told, as hidden fields. */
  fields: Readonly<Record<string, string>>;
}

/** Moves the focus to the question, which takes the place of the button that asked it. */
const focusOnShow = (element: HTMLElement | null) => element?.focus();

function Question({
  step,
  pending,
  busy,
  onKeep,
}: {
  step: ConfirmStep;
  pending: string;
  busy: boolean;
  onKeep: () => void;
}) {
  const questionId = useId();
  return (
    <div
      ref={focusOnShow}
      role="group"
      tabIndex={-1}
      aria-labelledby={questionId}
      className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4"
    >
      <p id={questionId} className="text-sm font-semibold wrap-anywhere text-red-900">
        {step.question}
      </p>
      <p className="text-sm text-red-900">{step.warning}</p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={DANGER_BUTTON}>
          {busy ? pending : step.button}
        </button>
        <button type="button" disabled={busy} onClick={onKeep} className={QUIET_BUTTON}>
          {step.keep}
        </button>
      </div>
    </div>
  );
}

/**
 * A button that does one thing, asked twice when it takes something away. Put it inside a
 * `NoticeArea`, which says that it is done: what it sits in may change or go with the answer.
 */
export function ConfirmButton({
  button,
  buttonLabel,
  pending,
  confirm,
  disabled = false,
  done,
  action,
  fields,
}: ButtonProps) {
  const announce = useAnnounce();
  const [asking, setAsking] = useState(false);
  const wasKept = useRef(false);
  const [state, submit, busy] = useActionState(async (prev: StaffActionState, form: FormData) => {
    const next = await action(prev, form);
    if (next.status === 'done') {
      // After an await this is outside the action's transition. Back inside, the message shows
      // together with the refreshed account.
      startTransition(() => {
        setAsking(false);
        announce(done);
      });
    }
    return next;
  }, IDLE);

  const keep = () => {
    wasKept.current = true;
    setAsking(false);
  };
  /** Gives the focus back to the button when the question it asked is put away. */
  const focusWhenKept = (element: HTMLButtonElement | null) => {
    if (element && wasKept.current) {
      wasKept.current = false;
      element.focus();
    }
  };

  return (
    <form action={submit} className="min-w-0 space-y-4">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {confirm && asking ? (
        <Question step={confirm} pending={pending} busy={busy} onKeep={keep} />
      ) : null}
      {confirm && !asking ? (
        <button
          ref={focusWhenKept}
          type="button"
          aria-label={buttonLabel}
          disabled={disabled}
          onClick={() => setAsking(true)}
          className={DANGER_BUTTON}
        >
          {button}
        </button>
      ) : null}
      {confirm ? null : (
        <button
          type="submit"
          aria-label={buttonLabel}
          disabled={busy || disabled}
          className={QUIET_BUTTON}
        >
          {busy ? pending : button}
        </button>
      )}
      {state.status === 'error' ? <StaffNotice state={state} done="" /> : null}
    </form>
  );
}

/** One thing done to an account, in a card of its own. `children` is what is chosen first. */
export function ConfirmAction({
  heading,
  intro,
  children,
  ...button
}: ButtonProps & { heading: string; intro: string; children?: ReactNode }) {
  return (
    <section className="space-y-4 rounded-2xl border border-border bg-white p-5">
      <div className="space-y-1">
        <h2 className="font-display text-xl font-semibold text-ink">{heading}</h2>
        <p className="text-sm text-subtle">{intro}</p>
      </div>
      {children}
      <ConfirmButton {...button} />
    </section>
  );
}
