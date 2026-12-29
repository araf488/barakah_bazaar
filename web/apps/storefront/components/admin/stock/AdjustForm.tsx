'use client';

import { useActionState } from 'react';

import { IDLE } from '../../../lib/admin/staffCall';
import { adjustStockAction } from '../../../lib/admin/stock/actions';
import type { StockLine } from '../../../lib/admin/stock/api';
import { ADJUST_COPY, COUNT_CHANGE_LABELS } from '../../../lib/admin/stock/copy';
import { COUNT_CHANGE_KEYS, STOCK_NOTE_MAX_LENGTH } from '../../../lib/admin/stock/rules';
import { submitKeepingChoices } from '../../checkout/submitKeepingChoices';
import { AdminInput, AdminSelect, AdminSubmit, AdminTextArea } from '../fields';
import { StaffNotice } from '../StaffNotice';

const OPTIONS = COUNT_CHANGE_KEYS.map((value) => ({ value, label: COUNT_CHANGE_LABELS[value] }));

/**
 * Corrects one pack's count at one hub. It empties once saved: the same correction sent again
 * would count twice.
 */
export function AdjustForm({ line }: { line: StockLine }) {
  const [state, action, pending] = useActionState(adjustStockAction, IDLE);
  return (
    <form
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      noValidate
      className="space-y-3"
    >
      <input type="hidden" name="warehouseId" value={line.warehouseId} />
      <input type="hidden" name="variantId" value={line.variantId} />
      <div key={state.status === 'done' ? state.at : 'typing'} className="space-y-3">
        <AdminSelect
          label={ADJUST_COPY.change}
          name="change"
          options={OPTIONS}
          placeholder={ADJUST_COPY.choose}
          required
        />
        <AdminInput
          label={ADJUST_COPY.quantity}
          name="quantity"
          inputMode="numeric"
          hint={ADJUST_COPY.quantityHint}
          required
        />
        <AdminTextArea
          label={ADJUST_COPY.note}
          name="note"
          rows={2}
          maxLength={STOCK_NOTE_MAX_LENGTH}
          hint={ADJUST_COPY.hint}
        />
      </div>
      <StaffNotice state={state} done={ADJUST_COPY.saved} />
      <AdminSubmit label={ADJUST_COPY.save} pending={ADJUST_COPY.saving} busy={pending} />
    </form>
  );
}
