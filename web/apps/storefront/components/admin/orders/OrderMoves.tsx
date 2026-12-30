'use client';

import { type FormEvent, startTransition, useActionState, useId, useState } from 'react';

import { transitionOrderAction } from '../../../lib/admin/orders/actions';
import {
  MOVE_BLOCK_REASONS,
  MOVE_LABELS,
  MOVE_WARNINGS,
  ORDER_DETAIL_COPY,
} from '../../../lib/admin/orders/copy';
import {
  FINAL_MOVES,
  moveBlock,
  ORDER_TRANSITIONS,
  STAFF_NOTE_MAX_LENGTH,
} from '../../../lib/admin/orders/rules';
import { IDLE } from '../../../lib/admin/staffCall';
import type { Order, OrderStatus } from '../../../lib/checkout/api';
import { StaffNotice } from '../StaffNotice';

const PRIMARY =
  'inline-flex min-h-11 items-center rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-light disabled:cursor-not-allowed disabled:opacity-50';
const DANGER =
  'inline-flex min-h-11 items-center rounded-xl border border-red-300 bg-white px-5 text-sm font-semibold text-red-800 transition hover:bg-red-50 disabled:opacity-50';
const QUIET =
  'inline-flex min-h-11 items-center rounded-xl border border-border bg-white px-5 text-sm font-semibold text-ink transition hover:border-brand hover:text-brand';

type MovableOrder = Pick<
  Order,
  'id' | 'status' | 'paymentMethod' | 'paymentStatus' | 'paymentHeld'
>;

/**
 * Sends the form with the button that was pressed, which names the status, and without React's
 * reset afterwards, so a refused move keeps the note that was typed.
 */
const submitWithButton = (
  event: FormEvent<HTMLFormElement>,
  dispatch: (form: FormData) => void,
) => {
  event.preventDefault();
  const submitter = (event.nativeEvent as SubmitEvent).submitter;
  const data = new FormData(event.currentTarget, submitter);
  startTransition(() => dispatch(data));
};

/**
 * The next steps this order can take, one button each, with a note for its history. A move that
 * ends the order (cancel, refund) asks once more; one that has to wait for the payment, or for its
 * approval, is shown as unavailable, with why, rather than offered and refused.
 */
export function OrderMoves({ order }: { order: MovableOrder }) {
  const [state, action, pending] = useActionState(transitionOrderAction, IDLE);
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState<OrderStatus | null>(null);
  const noteId = useId();
  const blockId = useId();
  const moves = ORDER_TRANSITIONS[order.status];
  const [lastStatus, setLastStatus] = useState(order.status);

  // A move that went through re-renders the page with the new status: start afresh.
  if (order.status !== lastStatus) {
    setLastStatus(order.status);
    setNote('');
    setConfirming(null);
  }

  if (moves.length === 0) {
    return <p className="text-sm text-subtle">{ORDER_DETAIL_COPY.noMoves}</p>;
  }

  const block = moves.map((to) => moveBlock(order, to)).find((reason) => reason !== null);

  return (
    <form
      action={action}
      onSubmit={(event) => submitWithButton(event, action)}
      noValidate
      className="space-y-4"
    >
      <input type="hidden" name="orderId" value={order.id} />
      <div>
        <label htmlFor={noteId} className="mb-1.5 block text-sm font-semibold text-ink">
          {ORDER_DETAIL_COPY.note}
        </label>
        <textarea
          id={noteId}
          name="note"
          rows={2}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={STAFF_NOTE_MAX_LENGTH}
          aria-describedby={`${noteId}-hint`}
          className="w-full resize-y rounded-xl border border-border bg-white px-4 py-2.5 text-base text-ink focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/30"
        />
        <p id={`${noteId}-hint`} className="mt-1 text-xs text-subtle">
          {ORDER_DETAIL_COPY.noteHint}
        </p>
      </div>
      {confirming ? (
        <div
          role="group"
          aria-labelledby={`${noteId}-confirm`}
          className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4"
        >
          <p id={`${noteId}-confirm`} className="text-sm font-semibold text-red-900">
            {ORDER_DETAIL_COPY.confirmTitle}
          </p>
          <p className="text-sm text-red-900">{MOVE_WARNINGS[confirming]}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              name="status"
              value={confirming}
              disabled={pending}
              className={DANGER}
            >
              {MOVE_LABELS[confirming]}
            </button>
            <button type="button" onClick={() => setConfirming(null)} className={QUIET}>
              {ORDER_DETAIL_COPY.confirmKeep}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {moves.map((to) =>
            FINAL_MOVES.includes(to) ? (
              <button
                key={to}
                type="button"
                onClick={() => setConfirming(to)}
                disabled={pending}
                className={DANGER}
              >
                {MOVE_LABELS[to]}
              </button>
            ) : (
              <button
                key={to}
                type="submit"
                name="status"
                value={to}
                disabled={pending || moveBlock(order, to) !== null}
                aria-describedby={moveBlock(order, to) ? blockId : undefined}
                className={PRIMARY}
              >
                {MOVE_LABELS[to]}
              </button>
            ),
          )}
        </div>
      )}
      {block ? (
        <p id={blockId} className="text-sm text-subtle">
          {MOVE_BLOCK_REASONS[block]}
        </p>
      ) : null}
      <StaffNotice state={state} done={ORDER_DETAIL_COPY.moved} />
    </form>
  );
}
