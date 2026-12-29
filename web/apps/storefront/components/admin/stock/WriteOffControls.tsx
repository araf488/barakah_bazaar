'use client';

import { formatCount } from '@barakah/ui';
import { startTransition, useActionState } from 'react';

import { fill } from '../../../lib/admin/plural';
import { IDLE, type StaffActionState } from '../../../lib/admin/staffCall';
import { writeOffBatchAction } from '../../../lib/admin/stock/actions';
import { WRITE_OFF_COPY, WRITE_OFF_REASON_LABELS } from '../../../lib/admin/stock/copy';
import { STOCK_NOTE_MAX_LENGTH, WRITE_OFF_REASONS } from '../../../lib/admin/stock/rules';
import { submitKeepingChoices } from '../../checkout/submitKeepingChoices';
import { AdminInput, AdminSelect, AdminSubmit, DANGER_BUTTON } from '../fields';
import { StaffNotice } from '../StaffNotice';
import { ChangeDetails } from './ChangeDetails';
import { useAnnounce } from './NoticeArea';

/** How a batch is named to staff: its lot, pack and hub. */
export interface BatchNames {
  batch: string;
  pack: string;
  hub: string;
}

const REASONS = WRITE_OFF_REASONS.map((value) => ({
  value,
  label: WRITE_OFF_REASON_LABELS[value],
}));

/** The action, saying above the list that it is done: an emptied batch leaves the list. */
const useWriteOff = (names: BatchNames) => {
  const announce = useAnnounce();
  return useActionState(async (prev: StaffActionState, form: FormData) => {
    const state = await writeOffBatchAction(prev, form);
    if (state.status === 'done') {
      // After an await this is outside the action's transition. Back inside, the message shows
      // together with the refreshed list.
      startTransition(() => announce(fill(WRITE_OFF_COPY.saved, { ...names })));
    }
    return state;
  }, IDLE);
};

/** One click for a batch that has expired: whatever is left of it, as expired. */
function WriteOffAll({
  batchId,
  left,
  names,
}: {
  batchId: string;
  left: number;
  names: BatchNames;
}) {
  const [state, action, pending] = useWriteOff(names);
  const count = formatCount(left);
  return (
    <form
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      className="space-y-3 py-1"
    >
      <input type="hidden" name="batchId" value={batchId} />
      <input type="hidden" name="reason" value="EXPIRY" />
      <input type="hidden" name="all" value="1" />
      {state.status === 'error' ? <StaffNotice state={state} done="" /> : null}
      <button
        type="submit"
        disabled={pending}
        aria-label={fill(WRITE_OFF_COPY.allNamed, { count, ...names })}
        className={DANGER_BUTTON}
      >
        {pending ? WRITE_OFF_COPY.saving : fill(WRITE_OFF_COPY.all, { count })}
      </button>
    </form>
  );
}

function WriteOffSome({
  batchId,
  left,
  isExpired,
  names,
}: {
  batchId: string;
  left: number;
  isExpired: boolean;
  names: BatchNames;
}) {
  const [state, action, pending] = useWriteOff(names);
  return (
    <form
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      noValidate
      className="space-y-3"
    >
      <input type="hidden" name="batchId" value={batchId} />
      <div key={state.status === 'done' ? state.at : 'typing'} className="space-y-3">
        <AdminSelect
          label={WRITE_OFF_COPY.reason}
          name="reason"
          options={REASONS}
          defaultValue={isExpired ? 'EXPIRY' : 'DAMAGE'}
        />
        <AdminInput
          label={WRITE_OFF_COPY.quantity}
          name="quantity"
          inputMode="numeric"
          hint={fill(WRITE_OFF_COPY.quantityHint, { count: formatCount(left) })}
          required
        />
        <AdminInput label={WRITE_OFF_COPY.note} name="note" maxLength={STOCK_NOTE_MAX_LENGTH} />
      </div>
      {state.status === 'error' ? <StaffNotice state={state} done="" /> : null}
      <AdminSubmit label={WRITE_OFF_COPY.save} pending={WRITE_OFF_COPY.saving} busy={pending} />
    </form>
  );
}

/** Throwing away a batch that has expired, or part of any batch. */
export function WriteOffControls({
  batchId,
  left,
  isExpired,
  names,
}: {
  batchId: string;
  /** Units in the batch as the page was drawn. */
  left: number;
  isExpired: boolean;
  names: BatchNames;
}) {
  return (
    <div>
      {isExpired ? <WriteOffAll batchId={batchId} left={left} names={names} /> : null}
      <ChangeDetails
        action={WRITE_OFF_COPY.open}
        label={fill(WRITE_OFF_COPY.openNamed, { ...names })}
      >
        <WriteOffSome batchId={batchId} left={left} isExpired={isExpired} names={names} />
      </ChangeDetails>
    </div>
  );
}
