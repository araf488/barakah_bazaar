'use client';

import { useActionState, useId, useState } from 'react';

import { createProductAction, updateProductAction } from '../../../lib/admin/catalog/actions';
import type { AdminCategory, AdminProductDetail } from '../../../lib/admin/catalog/api';
import {
  PRICING_MODE_LABELS,
  PRODUCT_COPY,
  STORAGE_TYPE_LABELS,
} from '../../../lib/admin/catalog/copy';
import {
  BRAND_MAX_LENGTH,
  DESCRIPTION_MAX_LENGTH,
  NAME_MAX_LENGTH,
  PRICING_MODES,
  SLUG_MAX_LENGTH,
  slugify,
  STORAGE_TYPES,
} from '../../../lib/admin/catalog/rules';
import { IDLE } from '../../../lib/admin/staffCall';
import { submitKeepingChoices } from '../../checkout/submitKeepingChoices';
import { FIELD, FIELD_LABEL } from '../../fieldLayout';
import { AdminCheckbox, AdminInput, AdminSelect, AdminSubmit, AdminTextArea } from '../fields';
import { StaffNotice } from '../StaffNotice';

const PRICING_OPTIONS = PRICING_MODES.map((value) => ({
  value,
  label: PRICING_MODE_LABELS[value],
}));
const STORAGE_OPTIONS = STORAGE_TYPES.map((value) => ({
  value,
  label: STORAGE_TYPE_LABELS[value],
}));

/** The slug field: filled from the English name on a new product until staff type their own. */
function SlugField({ slug, onChange }: { slug: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className={`${FIELD} sm:col-span-2`}>
      <label htmlFor={id} className={FIELD_LABEL}>
        {PRODUCT_COPY.slug}
      </label>
      <div className="min-w-0">
        <input
          id={id}
          name="slug"
          value={slug}
          onChange={(event) => onChange(event.target.value)}
          maxLength={SLUG_MAX_LENGTH}
          dir="ltr"
          autoComplete="off"
          spellCheck={false}
          aria-describedby={`${id}-hint`}
          className="min-h-11 w-full rounded-xl border border-border bg-white px-4 font-mono text-base text-ink focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/30"
        />
        <p id={`${id}-hint`} className="mt-1 text-xs text-subtle">
          {PRODUCT_COPY.slugHint.replace('{slug}', slug || '…')}
        </p>
      </div>
    </div>
  );
}

/**
 * A product's details, for a new draft or an existing product. Variants, pictures and publishing
 * live beside it on the product's page; this is only what describes the product itself.
 */
export function ProductForm({
  product,
  categories,
}: {
  product?: AdminProductDetail;
  categories: AdminCategory[];
}) {
  const editing = product !== undefined;
  const [state, action, pending] = useActionState(
    editing ? updateProductAction : createProductAction,
    IDLE,
  );
  const [slug, setSlug] = useState(product?.slug ?? '');
  const [slugTouched, setSlugTouched] = useState(editing);
  const categoryOptions = categories
    .filter((category) => category.isActive || category.id === product?.categoryId)
    .map((category) => ({ value: category.id, label: category.nameEn }));

  return (
    <form
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      noValidate
      className="space-y-5"
    >
      {editing ? <input type="hidden" name="productId" value={product.id} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminInput
          label={PRODUCT_COPY.nameEn}
          name="nameEn"
          defaultValue={product?.nameEn}
          maxLength={NAME_MAX_LENGTH}
          required
          onChange={slugTouched ? undefined : (value) => setSlug(slugify(value))}
        />
        <AdminInput
          label={PRODUCT_COPY.nameBn}
          name="nameBn"
          defaultValue={product?.nameBn}
          maxLength={NAME_MAX_LENGTH}
          required
        />
        <SlugField
          slug={slug}
          onChange={(value) => {
            setSlugTouched(true);
            setSlug(value);
          }}
        />
        <AdminSelect
          label={PRODUCT_COPY.category}
          name="categoryId"
          defaultValue={product?.categoryId}
          options={categoryOptions}
          placeholder={PRODUCT_COPY.chooseCategory}
          required
        />
        <AdminInput
          label={PRODUCT_COPY.brand}
          name="brand"
          defaultValue={product?.brand ?? ''}
          maxLength={BRAND_MAX_LENGTH}
        />
        <AdminTextArea
          label={PRODUCT_COPY.descriptionEn}
          name="descriptionEn"
          defaultValue={product?.descriptionEn ?? ''}
          maxLength={DESCRIPTION_MAX_LENGTH}
        />
        <AdminTextArea
          label={PRODUCT_COPY.descriptionBn}
          name="descriptionBn"
          defaultValue={product?.descriptionBn ?? ''}
          maxLength={DESCRIPTION_MAX_LENGTH}
        />
      </div>
      <fieldset className="grid gap-4 rounded-xl border border-border p-4 sm:grid-cols-2">
        <legend className="px-1 text-sm font-semibold text-ink">{PRODUCT_COPY.handling}</legend>
        <AdminSelect
          label={PRODUCT_COPY.pricingMode}
          name="pricingMode"
          defaultValue={product?.pricingMode ?? 'UNIT'}
          options={PRICING_OPTIONS}
        />
        <AdminSelect
          label={PRODUCT_COPY.storage}
          name="storageType"
          defaultValue={product?.storageType ?? 'AMBIENT'}
          options={STORAGE_OPTIONS}
        />
        <div className="sm:col-span-2">
          <AdminCheckbox
            label={PRODUCT_COPY.perishable}
            name="isPerishable"
            defaultChecked={product?.isPerishable ?? false}
          />
        </div>
        <AdminInput
          label={PRODUCT_COPY.shelfLife}
          name="shelfLifeHours"
          defaultValue={product?.shelfLifeHours?.toString() ?? ''}
          inputMode="numeric"
        />
        <AdminInput
          label={PRODUCT_COPY.maxDistance}
          name="maxDeliveryDistanceKm"
          defaultValue={product?.maxDeliveryDistanceKm?.toString() ?? ''}
          inputMode="numeric"
        />
      </fieldset>
      <StaffNotice state={state} done={PRODUCT_COPY.saved} />
      <AdminSubmit
        label={editing ? PRODUCT_COPY.save : PRODUCT_COPY.create}
        pending={editing ? PRODUCT_COPY.saving : PRODUCT_COPY.creating}
        busy={pending}
      />
    </form>
  );
}
