'use client';

import { useActionState } from 'react';

import { createZoneAction, updateZoneAction } from '../../../lib/admin/delivery/actions';
import type { DeliveryZone } from '../../../lib/admin/delivery/api';
import { DELIVERY_NAME_MAX_LENGTH } from '../../../lib/admin/delivery/rules';
import { PLACES_COPY, ZONE_COPY } from '../../../lib/admin/delivery/zoneCopy';
import { poyshaToTaka } from '../../../lib/admin/orders/rules';
import { IDLE } from '../../../lib/admin/staffCall';
import { submitKeepingChoices } from '../../checkout/submitKeepingChoices';
import { AdminInput, AdminSubmit } from '../fields';
import { StaffNotice } from '../StaffNotice';
import { FIELDSET, LEGEND } from './parts';
import { PlacesField, type TakenPlace } from './PlacesField';

const taka = (poysha: number | null | undefined): string =>
  typeof poysha === 'number' ? poyshaToTaka(poysha) : '';

/** A new zone (no `zone`), or an existing one's name, fee and places. */
export function ZoneForm({
  zone,
  taken,
}: {
  zone?: DeliveryZone | undefined;
  taken: readonly TakenPlace[];
}) {
  const [state, action, pending] = useActionState(zone ? updateZoneAction : createZoneAction, IDLE);
  return (
    <form
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      noValidate
      className="space-y-5"
    >
      {zone ? <input type="hidden" name="id" value={zone.id} /> : null}
      <fieldset className={FIELDSET}>
        <legend className={LEGEND}>{ZONE_COPY.detailsHeading}</legend>
        <AdminInput
          label={ZONE_COPY.nameEn}
          name="nameEn"
          defaultValue={zone?.nameEn}
          maxLength={DELIVERY_NAME_MAX_LENGTH}
          hint={ZONE_COPY.nameHint}
          required
        />
        <AdminInput
          label={ZONE_COPY.nameBn}
          name="nameBn"
          defaultValue={zone?.nameBn ?? ''}
          maxLength={DELIVERY_NAME_MAX_LENGTH}
        />
      </fieldset>
      <fieldset className={FIELDSET}>
        <legend className={LEGEND}>{ZONE_COPY.feeHeading}</legend>
        <AdminInput
          label={ZONE_COPY.fee}
          name="fee"
          defaultValue={taka(zone?.feePoysha)}
          inputMode="decimal"
          hint={ZONE_COPY.feeHint}
          required
        />
        <AdminInput
          label={ZONE_COPY.freeFrom}
          name="freeFrom"
          defaultValue={taka(zone?.freeAbovePoysha)}
          inputMode="decimal"
          hint={ZONE_COPY.freeFromHint}
        />
      </fieldset>
      <PlacesField
        initial={zone?.rules ?? []}
        taken={taken}
        intro={zone?.isDefault ? PLACES_COPY.defaultIntro : PLACES_COPY.intro}
        savedAt={state.status === 'done' ? state.at : null}
      />
      <StaffNotice state={state} done={ZONE_COPY.saved} />
      <AdminSubmit
        label={zone ? ZONE_COPY.save : ZONE_COPY.create}
        pending={zone ? ZONE_COPY.saving : ZONE_COPY.creating}
        busy={pending}
      />
    </form>
  );
}
