'use client';

import { useActionState } from 'react';

import { poyshaToTaka } from '../../../lib/admin/orders/rules';
import { IDLE } from '../../../lib/admin/staffCall';
import { setBatchCostAction } from '../../../lib/admin/stock/actions';
import { COST_COPY } from '../../../lib/admin/stock/copy';
import { submitKeepingChoices } from '../../checkout/submitKeepingChoices';
import { AdminInput, AdminSubmit } from '../fields';
import { StaffNotice } from '../StaffNotice';

/** What one unit of a batch cost to buy, typed in taka; empty when it is not known. */
export function BatchCostForm({
  batchId,
  unitCostPoysha,
}: {
  batchId: string;
  unitCostPoysha: number | null;
}) {
  const [state, action, pending] = useActionState(setBatchCostAction, IDLE);
  return (
    <form
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      noValidate
      className="space-y-3"
    >
      <input type="hidden" name="batchId" value={batchId} />
      <AdminInput
        label={COST_COPY.label}
        name="cost"
        defaultValue={unitCostPoysha === null ? '' : poyshaToTaka(unitCostPoysha)}
        inputMode="decimal"
        hint={COST_COPY.hint}
      />
      <StaffNotice state={state} done={COST_COPY.saved} />
      <AdminSubmit label={COST_COPY.save} pending={COST_COPY.saving} busy={pending} />
    </form>
  );
}
