'use client';

import { useActionState, useId, useState } from 'react';

import { MAX_ADDRESS_LINE_LENGTH } from '../../../lib/account/rules';
import { STORAGE_TYPES } from '../../../lib/admin/catalog/rules';
import { IDLE, type StaffActionState } from '../../../lib/admin/staffCall';
import type { Hub } from '../../../lib/admin/stock/api';
import { createHubAction, updateHubAction } from '../../../lib/admin/stock/hubActions';
import { HUB_COPY, HUB_FORM_ERRORS, HUB_STORAGE_LABELS } from '../../../lib/admin/stock/hubCopy';
import { HUB_CODE_MAX_LENGTH, HUB_NAME_MAX_LENGTH } from '../../../lib/admin/stock/rules';
import { PlacePicker } from '../../account/PlacePicker';
import { submitKeepingChoices } from '../../checkout/submitKeepingChoices';
import { AdminCheckbox, AdminInput, AdminSubmit } from '../fields';
import { StaffNotice } from '../StaffNotice';

const FIELDSET = 'grid gap-4 rounded-xl border border-border bg-white p-4 sm:grid-cols-2';
const LEGEND = 'px-1 text-sm font-semibold text-ink';
const WIDE = 'sm:col-span-2';
const POST_CODE_LENGTH = 4;

const mapText = (hub: Hub | undefined): string =>
  hub && hub.latitude !== null && hub.longitude !== null ? `${hub.latitude}, ${hub.longitude}` : '';

/** The place chain, the street, and the post code, which the chosen area fills in. */
function AddressFields({
  hub,
  placeMissing,
  errorId,
}: {
  hub: Hub | undefined;
  placeMissing: boolean;
  errorId: string;
}) {
  const [postCode, setPostCode] = useState(hub?.postCode ?? '');
  return (
    <fieldset className={FIELDSET}>
      <legend className={LEGEND}>{HUB_COPY.addressHeading}</legend>
      <PlacePicker
        initial={{
          division: hub?.division ?? '',
          district: hub?.district ?? '',
          unit: hub?.unit ?? '',
          area: hub?.area ?? '',
        }}
        initialUnlisted={false}
        listedOnly
        className={`grid gap-4 sm:grid-cols-2 ${WIDE}`}
        onArea={(area) => area?.postCode && setPostCode(area.postCode)}
        invalid={placeMissing}
        errorId={errorId}
      />
      <AdminInput
        label={HUB_COPY.addressLine}
        name="addressLine"
        defaultValue={hub?.addressLine}
        maxLength={MAX_ADDRESS_LINE_LENGTH}
        required
        className={WIDE}
      />
      {/* Keyed: a fresh field for the area's code, which can still be typed over. */}
      <AdminInput
        key={postCode}
        label={HUB_COPY.postCode}
        name="postCode"
        defaultValue={postCode}
        maxLength={POST_CODE_LENGTH}
        inputMode="numeric"
        hint={HUB_COPY.postCodeHint}
      />
    </fieldset>
  );
}

function StorageFields({ hub }: { hub: Hub | undefined }) {
  const hintId = useId();
  const kept = hub?.storageTypes ?? ['AMBIENT'];
  return (
    <fieldset
      aria-describedby={hintId}
      className="space-y-1 rounded-xl border border-border bg-white p-4"
    >
      <legend className={LEGEND}>{HUB_COPY.storageHeading}</legend>
      <div className="flex flex-wrap gap-x-6">
        {STORAGE_TYPES.map((type) => (
          <AdminCheckbox
            key={type}
            label={HUB_STORAGE_LABELS[type]}
            name="storage"
            value={type}
            defaultChecked={kept.includes(type)}
          />
        ))}
      </div>
      <p id={hintId} className="text-xs text-subtle">
        {HUB_COPY.storageHint}
      </p>
    </fieldset>
  );
}

const isPlaceMissing = (state: StaffActionState): boolean =>
  state.status === 'error' && state.message === HUB_FORM_ERRORS.place;

/** A new hub (no `hub`), or an existing one's details, every field sent each save. */
export function HubForm({ hub }: { hub?: Hub | undefined }) {
  const [state, action, pending] = useActionState(hub ? updateHubAction : createHubAction, IDLE);
  const noticeId = useId();
  return (
    <form
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      noValidate
      className="space-y-5"
    >
      {hub ? <input type="hidden" name="hubId" value={hub.id} /> : null}
      <fieldset className={FIELDSET}>
        <legend className={LEGEND}>{HUB_COPY.detailsHeading}</legend>
        <AdminInput
          label={HUB_COPY.code}
          name="code"
          defaultValue={hub?.code}
          maxLength={HUB_CODE_MAX_LENGTH}
          dir="ltr"
          hint={HUB_COPY.codeHint}
          required
          className={WIDE}
        />
        <AdminInput
          label={HUB_COPY.nameEn}
          name="nameEn"
          defaultValue={hub?.nameEn}
          maxLength={HUB_NAME_MAX_LENGTH}
          required
        />
        <AdminInput
          label={HUB_COPY.nameBn}
          name="nameBn"
          defaultValue={hub?.nameBn ?? ''}
          maxLength={HUB_NAME_MAX_LENGTH}
        />
      </fieldset>
      <AddressFields hub={hub} placeMissing={isPlaceMissing(state)} errorId={noticeId} />
      <StorageFields hub={hub} />
      <fieldset className={FIELDSET}>
        <legend className={LEGEND}>{HUB_COPY.deliveryHeading}</legend>
        <AdminInput
          label={HUB_COPY.map}
          name="map"
          defaultValue={mapText(hub)}
          dir="ltr"
          hint={HUB_COPY.mapHint}
        />
        <AdminInput
          label={HUB_COPY.radius}
          name="radius"
          defaultValue={hub?.serviceRadiusKm?.toString() ?? ''}
          inputMode="numeric"
          hint={HUB_COPY.radiusHint}
        />
      </fieldset>
      <div id={noticeId}>
        <StaffNotice state={state} done={HUB_COPY.saved} />
      </div>
      <AdminSubmit
        label={hub ? HUB_COPY.save : HUB_COPY.create}
        pending={hub ? HUB_COPY.saving : HUB_COPY.creating}
        busy={pending}
      />
    </form>
  );
}
