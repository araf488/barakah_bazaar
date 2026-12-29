'use client';

import { formatCount } from '@barakah/ui';
import { useActionState } from 'react';

import { fill } from '../../../lib/admin/plural';
import { IDLE, type StaffActionState } from '../../../lib/admin/staffCall';
import { receiveStockAction } from '../../../lib/admin/stock/actions';
import type { Hub, StockVariant } from '../../../lib/admin/stock/api';
import { RECEIVE_COPY } from '../../../lib/admin/stock/copy';
import { LOT_MAX_LENGTH, STOCK_NOTE_MAX_LENGTH } from '../../../lib/admin/stock/rules';
import { submitKeepingChoices } from '../../checkout/submitKeepingChoices';
import { AdminInput, AdminSelect, AdminSubmit } from '../fields';
import { StaffNotice } from '../StaffNotice';

interface Outcome {
  state: StaffActionState;
  /** What was booked, in words: the form that said it has been emptied. */
  booked: string;
}

/**
 * Books one pack into one hub. Once it is saved the pack and hub stay, for the next batch of the
 * same delivery, and the rest empties: the same delivery sent again would count twice.
 */
export function ReceiveForm({
  packs,
  pack,
  hubs,
  isPerishable,
}: {
  packs: StockVariant[];
  /** The pack to start from. */
  pack?: string | undefined;
  hubs: Hub[];
  isPerishable: boolean;
}) {
  const describe = (form: FormData): string =>
    fill(RECEIVE_COPY.saved, {
      count: formatCount(Number(form.get('quantity'))),
      pack: packs.find(({ variantId }) => variantId === form.get('variantId'))?.nameEn ?? '',
      hub: hubs.find(({ id }) => id === form.get('warehouseId'))?.nameEn ?? '',
    });
  const [{ state, booked }, action, pending] = useActionState(
    async (_prev: Outcome, form: FormData): Promise<Outcome> => ({
      state: await receiveStockAction(IDLE, form),
      booked: describe(form),
    }),
    { state: IDLE, booked: '' },
  );
  const firstPack = packs.some(({ variantId }) => variantId === pack) ? pack : packs[0]?.variantId;

  return (
    <form
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      noValidate
      className="space-y-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminSelect
          label={RECEIVE_COPY.pack}
          name="variantId"
          options={packs.map(({ variantId, nameEn, sku }) => ({
            value: variantId,
            label: `${nameEn} (${sku})`,
          }))}
          defaultValue={firstPack}
        />
        <AdminSelect
          label={RECEIVE_COPY.hub}
          name="warehouseId"
          options={hubs.map(({ id, nameEn }) => ({ value: id, label: nameEn }))}
          placeholder={hubs.length > 1 ? RECEIVE_COPY.chooseHub : undefined}
          defaultValue={hubs.length === 1 ? hubs[0]?.id : ''}
          hint={RECEIVE_COPY.hubHint}
          required
        />
      </div>
      <div
        key={state.status === 'done' ? state.at : 'typing'}
        className="grid gap-4 sm:grid-cols-2"
      >
        <AdminInput
          label={RECEIVE_COPY.quantity}
          name="quantity"
          inputMode="numeric"
          hint={RECEIVE_COPY.quantityHint}
          required
        />
        <AdminInput
          label={RECEIVE_COPY.expiry}
          name="expiry"
          type="date"
          hint={isPerishable ? RECEIVE_COPY.expiryHint : RECEIVE_COPY.expiryOptionalHint}
          required={isPerishable}
        />
        <AdminInput label={RECEIVE_COPY.lot} name="lot" maxLength={LOT_MAX_LENGTH} />
        <AdminInput
          label={RECEIVE_COPY.cost}
          name="cost"
          inputMode="decimal"
          hint={RECEIVE_COPY.costHint}
        />
        <AdminInput
          label={RECEIVE_COPY.note}
          name="note"
          maxLength={STOCK_NOTE_MAX_LENGTH}
          className="sm:col-span-2"
        />
      </div>
      <StaffNotice state={state} done={booked} />
      <AdminSubmit label={RECEIVE_COPY.save} pending={RECEIVE_COPY.saving} busy={pending} />
    </form>
  );
}
