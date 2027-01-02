'use client';

import { useActionState, useState } from 'react';

import {
  createPromotionAction,
  updatePromotionAction,
} from '../../../lib/admin/promotions/actions';
import type { AdminPromotion } from '../../../lib/admin/promotions/api';
import { PROMOTION_COPY, PROMOTION_TYPE_LABELS } from '../../../lib/admin/promotions/copy';
import {
  isoToDhakaInput,
  PROMO_CODE_MAX_LENGTH,
  PROMO_NAME_MAX_LENGTH,
  PROMOTION_TYPES,
  type PromotionType,
} from '../../../lib/admin/promotions/rules';
import { poyshaToTaka } from '../../../lib/admin/orders/rules';
import { IDLE } from '../../../lib/admin/staffCall';
import { submitKeepingChoices } from '../../checkout/submitKeepingChoices';
import { AdminCheckbox, AdminInput, AdminSelect, AdminSubmit } from '../fields';
import { StaffNotice } from '../StaffNotice';

const TYPE_OPTIONS = PROMOTION_TYPES.map((type) => ({
  value: type,
  label: PROMOTION_TYPE_LABELS[type],
}));

const FIELDSET = 'grid gap-4 rounded-xl border border-border bg-white p-4 sm:grid-cols-2';
const LEGEND = 'px-1 text-sm font-semibold text-ink';

const taka = (poysha: number | null | undefined): string =>
  poysha === null || poysha === undefined ? '' : poyshaToTaka(poysha);

const whole = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : String(value);

/**
 * The amount field for the chosen type: percent, taka, or a note that there is nothing to set.
 * Each input is keyed by its type, so switching type gives a fresh field rather than React
 * reusing the old one with a percent left in a taka box.
 */
function DiscountFields({
  type,
  promotion,
}: {
  type: PromotionType;
  promotion?: AdminPromotion | undefined;
}) {
  const sameType = promotion?.type === type;
  if (type === 'FREE_DELIVERY') {
    return <p className="text-sm text-subtle sm:col-span-2">{PROMOTION_COPY.freeDeliveryNote}</p>;
  }
  if (type === 'FIXED_AMOUNT') {
    return (
      <AdminInput
        key="amount"
        label={PROMOTION_COPY.amount}
        name="amount"
        defaultValue={sameType ? taka(promotion?.value) : ''}
        inputMode="decimal"
        required
      />
    );
  }
  return (
    <>
      <AdminInput
        key="percent"
        label={PROMOTION_COPY.percent}
        name="percent"
        defaultValue={sameType ? whole(promotion?.value) : ''}
        inputMode="numeric"
        hint={PROMOTION_COPY.percentHint}
        required
      />
      <AdminInput
        label={PROMOTION_COPY.maxDiscount}
        name="maxDiscount"
        defaultValue={taka(promotion?.maxDiscountPoysha)}
        inputMode="decimal"
        hint={PROMOTION_COPY.maxDiscountHint}
      />
    </>
  );
}

/** A promo code's terms: a new one (no `promotion`) or an existing one, every field sent each save. */
export function PromotionForm({ promotion }: { promotion?: AdminPromotion }) {
  const editing = promotion !== undefined;
  const [state, action, pending] = useActionState(
    editing ? updatePromotionAction : createPromotionAction,
    IDLE,
  );
  const [type, setType] = useState<PromotionType>(promotion?.type ?? 'PERCENTAGE');

  return (
    <form
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      noValidate
      className="space-y-5"
    >
      {editing ? <input type="hidden" name="promotionId" value={promotion.id} /> : null}
      <fieldset className={FIELDSET}>
        <legend className={LEGEND}>{PROMOTION_COPY.detailsHeading}</legend>
        <AdminInput
          label={PROMOTION_COPY.code}
          name="code"
          defaultValue={promotion?.code}
          maxLength={PROMO_CODE_MAX_LENGTH}
          dir="ltr"
          hint={PROMOTION_COPY.codeHint}
          required
          className="sm:col-span-2"
        />
        <AdminInput
          label={PROMOTION_COPY.nameEn}
          name="nameEn"
          defaultValue={promotion?.nameEn}
          maxLength={PROMO_NAME_MAX_LENGTH}
          required
        />
        <AdminInput
          label={PROMOTION_COPY.nameBn}
          name="nameBn"
          defaultValue={promotion?.nameBn ?? ''}
          maxLength={PROMO_NAME_MAX_LENGTH}
        />
      </fieldset>
      <fieldset className={FIELDSET}>
        <legend className={LEGEND}>{PROMOTION_COPY.discountHeading}</legend>
        <div className="sm:col-span-2">
          <TypeSelect value={type} onChange={setType} />
        </div>
        <DiscountFields type={type} promotion={promotion} />
        <AdminInput
          label={PROMOTION_COPY.minSubtotal}
          name="minSubtotal"
          defaultValue={
            promotion && promotion.minSubtotalPoysha > 0 ? taka(promotion.minSubtotalPoysha) : ''
          }
          inputMode="decimal"
        />
      </fieldset>
      <fieldset className={FIELDSET}>
        <legend className={LEGEND}>{PROMOTION_COPY.windowHeading}</legend>
        <AdminInput
          type="datetime-local"
          label={PROMOTION_COPY.startsAt}
          name="startsAt"
          defaultValue={promotion ? isoToDhakaInput(promotion.startsAt) : ''}
          hint={PROMOTION_COPY.timeHint}
          required
        />
        <AdminInput
          type="datetime-local"
          label={PROMOTION_COPY.endsAt}
          name="endsAt"
          defaultValue={promotion?.endsAt ? isoToDhakaInput(promotion.endsAt) : ''}
          hint={PROMOTION_COPY.timeHint}
        />
      </fieldset>
      <fieldset className={FIELDSET}>
        <legend className={LEGEND}>{PROMOTION_COPY.limitsHeading}</legend>
        <AdminInput
          label={PROMOTION_COPY.usageLimit}
          name="usageLimit"
          defaultValue={whole(promotion?.usageLimit)}
          inputMode="numeric"
          hint={PROMOTION_COPY.limitHint}
        />
        <AdminInput
          label={PROMOTION_COPY.perCustomerLimit}
          name="perCustomerLimit"
          defaultValue={whole(promotion?.perCustomerLimit)}
          inputMode="numeric"
          hint={PROMOTION_COPY.limitHint}
        />
        <div className="sm:col-span-2">
          <AdminCheckbox
            label={PROMOTION_COPY.isActive}
            name="isActive"
            defaultChecked={promotion?.isActive ?? true}
          />
          <p className="text-xs text-subtle">{PROMOTION_COPY.isActiveHint}</p>
        </div>
        <div className="sm:col-span-2">
          <AdminCheckbox
            label={PROMOTION_COPY.isPublic}
            name="isPublic"
            defaultChecked={promotion?.isPublic ?? false}
          />
          <p className="text-xs text-subtle">{PROMOTION_COPY.isPublicHint}</p>
        </div>
      </fieldset>
      <StaffNotice state={state} done={PROMOTION_COPY.saved} />
      <AdminSubmit
        label={editing ? PROMOTION_COPY.save : PROMOTION_COPY.create}
        pending={editing ? PROMOTION_COPY.saving : PROMOTION_COPY.creating}
        busy={pending}
      />
    </form>
  );
}

/** The type picker; changing it swaps the amount fields below. */
function TypeSelect({
  value,
  onChange,
}: {
  value: PromotionType;
  onChange: (type: PromotionType) => void;
}) {
  return (
    <AdminSelect
      label={PROMOTION_COPY.type}
      name="type"
      defaultValue={value}
      options={TYPE_OPTIONS}
      onChange={(next) => onChange(next as PromotionType)}
      required
    />
  );
}
