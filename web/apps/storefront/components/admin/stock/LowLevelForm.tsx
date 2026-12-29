'use client';

import { useActionState } from 'react';

import { IDLE } from '../../../lib/admin/staffCall';
import { setLowLevelAction } from '../../../lib/admin/stock/actions';
import type { StockLine } from '../../../lib/admin/stock/api';
import { LEVEL_COPY } from '../../../lib/admin/stock/copy';
import { submitKeepingChoices } from '../../checkout/submitKeepingChoices';
import { AdminInput, AdminSubmit } from '../fields';
import { StaffNotice } from '../StaffNotice';

/** How few units of one pack count as low at one hub; empty goes back to the default. */
export function LowLevelForm({ line }: { line: StockLine }) {
  const [state, action, pending] = useActionState(setLowLevelAction, IDLE);
  return (
    <form
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      noValidate
      className="space-y-3"
    >
      <input type="hidden" name="warehouseId" value={line.warehouseId} />
      <input type="hidden" name="variantId" value={line.variantId} />
      <AdminInput
        label={LEVEL_COPY.label}
        name="level"
        defaultValue={line.reorderLevel?.toString() ?? ''}
        inputMode="numeric"
        hint={LEVEL_COPY.hint}
      />
      <StaffNotice state={state} done={LEVEL_COPY.saved} />
      <AdminSubmit label={LEVEL_COPY.save} pending={LEVEL_COPY.saving} busy={pending} />
    </form>
  );
}
