'use client';

import { formatPoysha } from '@barakah/ui';
import { useActionState, useId, useState } from 'react';

import { poyshaToTaka, takaToPoysha } from '../../../lib/admin/orders/rules';
import { collectCashAction, refundOrderAction } from '../../../lib/admin/payments/actions';
import { ORDER_PAYMENT_COPY } from '../../../lib/admin/payments/copy';
import { PAYMENT_NOTE_MAX_LENGTH } from '../../../lib/admin/payments/rules';
import { IDLE } from '../../../lib/admin/staffCall';
import { submitKeepingChoices } from '../../checkout/submitKeepingChoices';
import { FIELD, FIELD_LABEL } from '../../fieldLayout';
import { StaffNotice } from '../StaffNotice';

const LOCALE = 'en';
const INPUT =
  'min-h-11 w-full rounded-xl border border-border bg-white px-4 text-base text-ink focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/30';
const PRIMARY =
  'inline-flex min-h-11 items-center rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-light disabled:opacity-50';
const DANGER =
  'inline-flex min-h-11 items-center rounded-xl border border-red-300 bg-white px-5 text-sm font-semibold text-red-800 transition hover:bg-red-50 disabled:opacity-50';
const QUIET =
  'inline-flex min-h-11 items-center rounded-xl border border-border bg-white px-5 text-sm font-semibold text-ink transition hover:border-brand hover:text-brand';

function Field({
  label,
  name,
  value,
  onChange,
  inputMode,
  maxLength,
  hint,
}: {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  inputMode?: 'decimal';
  maxLength?: number;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className={FIELD}>
      <label htmlFor={id} className={FIELD_LABEL}>
        {label}
      </label>
      <div className="min-w-0">
        <input
          id={id}
          name={name}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          inputMode={inputMode}
          maxLength={maxLength}
          autoComplete="off"
          aria-describedby={hint ? `${id}-hint` : undefined}
          className={INPUT}
        />
        {hint ? (
          <p id={`${id}-hint`} className="mt-1 text-xs text-subtle">
            {hint}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** The rider's cash, starting at the full balance still owed. */
export function CollectCashForm({
  orderId,
  outstandingPoysha,
}: {
  orderId: string;
  outstandingPoysha: number;
}) {
  const [state, action, pending] = useActionState(collectCashAction, IDLE);
  const [amount, setAmount] = useState(poyshaToTaka(outstandingPoysha));
  const [note, setNote] = useState('');
  const [balance, setBalance] = useState(outstandingPoysha);

  // Recorded cash changes what is owed: start the next entry from the new balance.
  if (balance !== outstandingPoysha) {
    setBalance(outstandingPoysha);
    setAmount(poyshaToTaka(outstandingPoysha));
    setNote('');
  }

  return (
    <form
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      noValidate
      className="space-y-3"
    >
      <h3 className="font-semibold text-ink">{ORDER_PAYMENT_COPY.cashTitle}</h3>
      <p className="text-sm text-subtle">{ORDER_PAYMENT_COPY.cashHint}</p>
      <input type="hidden" name="orderId" value={orderId} />
      <div className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
        <Field
          label={ORDER_PAYMENT_COPY.cashAmount}
          name="amount"
          value={amount}
          onChange={setAmount}
          inputMode="decimal"
        />
        <Field
          label={ORDER_PAYMENT_COPY.cashNote}
          name="note"
          value={note}
          onChange={setNote}
          maxLength={PAYMENT_NOTE_MAX_LENGTH}
        />
      </div>
      <button type="submit" disabled={pending} className={PRIMARY}>
        {pending ? ORDER_PAYMENT_COPY.cashPending : ORDER_PAYMENT_COPY.cashSubmit}
      </button>
      <StaffNotice state={state} done={ORDER_PAYMENT_COPY.cashDone} />
    </form>
  );
}

/**
 * Money back to the customer. Asked once more before it is sent, naming the amount: an online
 * refund is real money leaving the account and cannot be called back from here.
 */
export function RefundForm({ orderId }: { orderId: string }) {
  const [state, action, pending] = useActionState(refundOrderAction, IDLE);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [answered, setAnswered] = useState(0);

  // A refund that went through clears the form, so the same amount is not sent twice.
  if (state.status === 'done' && state.at !== answered) {
    setAnswered(state.at);
    setAmount('');
    setReason('');
  }
  const poysha = takaToPoysha(amount);
  const question =
    amount.trim() === ''
      ? ORDER_PAYMENT_COPY.refundAll
      : ORDER_PAYMENT_COPY.refundConfirm.replace(
          '{amount}',
          poysha ? formatPoysha(poysha, LOCALE) : amount,
        );

  return (
    <form
      action={action}
      onSubmit={(event) => {
        setConfirming(false);
        submitKeepingChoices(event, action);
      }}
      noValidate
      className="space-y-3"
    >
      <h3 className="font-semibold text-ink">{ORDER_PAYMENT_COPY.refundTitle}</h3>
      <p className="text-sm text-subtle">{ORDER_PAYMENT_COPY.refundHint}</p>
      <input type="hidden" name="orderId" value={orderId} />
      <div className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
        <Field
          label={ORDER_PAYMENT_COPY.refundAmount}
          name="amount"
          value={amount}
          onChange={setAmount}
          inputMode="decimal"
          hint={ORDER_PAYMENT_COPY.refundAmountHint}
        />
        <Field
          label={ORDER_PAYMENT_COPY.refundReason}
          name="reason"
          value={reason}
          onChange={setReason}
          maxLength={PAYMENT_NOTE_MAX_LENGTH}
        />
      </div>
      {confirming ? (
        <div
          role="group"
          aria-label={question}
          className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4"
        >
          <p className="text-sm font-semibold text-red-900">{question}</p>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={pending} className={DANGER}>
              {ORDER_PAYMENT_COPY.refundYes}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className={QUIET}>
              {ORDER_PAYMENT_COPY.refundKeep}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          disabled={pending}
          className={DANGER}
        >
          {pending ? ORDER_PAYMENT_COPY.refundPending : ORDER_PAYMENT_COPY.refundSubmit}
        </button>
      )}
      <StaffNotice state={state} done={ORDER_PAYMENT_COPY.refundDone} />
    </form>
  );
}
