'use client';

import { useActionState, useState } from 'react';

import { saveVariantAction } from '../../../lib/admin/catalog/actions';
import type { AdminVariant } from '../../../lib/admin/catalog/api';
import { VARIANT_COPY } from '../../../lib/admin/catalog/copy';
import {
  NAME_MAX_LENGTH,
  type PricingMode,
  SKU_MAX_LENGTH,
  UNIT_LABEL_MAX_LENGTH,
} from '../../../lib/admin/catalog/rules';
import { poyshaToTaka } from '../../../lib/admin/orders/rules';
import { IDLE } from '../../../lib/admin/staffCall';
import { submitKeepingChoices } from '../../checkout/submitKeepingChoices';
import { AdminInput, AdminSubmit } from '../fields';
import { StaffNotice } from '../StaffNotice';

/**
 * One variant's fields: a new one (no `variant`) or an existing one. Prices are typed in taka.
 * A new variant's form empties itself once it is added, ready for the next size.
 */
export function VariantForm({
  productId,
  pricingMode,
  variant,
}: {
  productId: string;
  pricingMode: PricingMode;
  variant?: AdminVariant;
}) {
  const [state, action, pending] = useActionState(saveVariantAction, IDLE);
  const [added, setAdded] = useState(0);
  const editing = variant !== undefined;

  // A variant that was added clears the form: a fresh key remounts its uncontrolled fields.
  if (!editing && state.status === 'done' && state.at !== added) {
    setAdded(state.at);
  }

  return (
    <form
      key={editing ? variant.id : added}
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      noValidate
      className="space-y-4"
    >
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="productPricingMode" value={pricingMode} />
      {editing ? <input type="hidden" name="variantId" value={variant.id} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminInput
          label={VARIANT_COPY.sku}
          name="sku"
          defaultValue={variant?.sku}
          maxLength={SKU_MAX_LENGTH}
          dir="ltr"
          required
        />
        <AdminInput
          label={VARIANT_COPY.unitLabel}
          name="unitLabel"
          defaultValue={variant?.unitLabel}
          maxLength={UNIT_LABEL_MAX_LENGTH}
          hint={VARIANT_COPY.unitLabelHint}
          required
        />
        <AdminInput
          label={VARIANT_COPY.nameEn}
          name="nameEn"
          defaultValue={variant?.nameEn}
          maxLength={NAME_MAX_LENGTH}
          required
        />
        <AdminInput
          label={VARIANT_COPY.nameBn}
          name="nameBn"
          defaultValue={variant?.nameBn}
          maxLength={NAME_MAX_LENGTH}
          required
        />
        <AdminInput
          label={VARIANT_COPY.price}
          name="price"
          defaultValue={variant ? poyshaToTaka(variant.pricePoysha) : ''}
          inputMode="decimal"
          required
        />
        <AdminInput
          label={VARIANT_COPY.compareAt}
          name="compareAt"
          defaultValue={
            variant?.compareAtPricePoysha ? poyshaToTaka(variant.compareAtPricePoysha) : ''
          }
          inputMode="decimal"
          hint={VARIANT_COPY.compareAtHint}
        />
        <AdminInput
          label={pricingMode === 'WEIGHT' ? VARIANT_COPY.weight : VARIANT_COPY.weightOptional}
          name="weightGrams"
          defaultValue={variant?.weightGrams?.toString() ?? ''}
          inputMode="numeric"
          required={pricingMode === 'WEIGHT'}
        />
      </div>
      <StaffNotice state={state} done={editing ? VARIANT_COPY.saved : VARIANT_COPY.created} />
      <AdminSubmit
        label={editing ? VARIANT_COPY.save : VARIANT_COPY.create}
        pending={editing ? VARIANT_COPY.saving : VARIANT_COPY.creating}
        busy={pending}
      />
    </form>
  );
}
