'use client';

import { useActionState, useState } from 'react';

import { deactivateCategoryAction, saveCategoryAction } from '../../../lib/admin/catalog/actions';
import type { AdminCategory } from '../../../lib/admin/catalog/api';
import { CATEGORY_COPY } from '../../../lib/admin/catalog/copy';
import { NAME_MAX_LENGTH, SLUG_MAX_LENGTH } from '../../../lib/admin/catalog/rules';
import { IDLE } from '../../../lib/admin/staffCall';
import { submitKeepingChoices } from '../../checkout/submitKeepingChoices';
import { AdminInput, AdminSelect, AdminSubmit, DANGER_BUTTON, QUIET_BUTTON } from '../fields';
import { StaffNotice } from '../StaffNotice';

/** A category's fields: a new one (no `category`) or an existing one. */
export function CategoryForm({
  category,
  categories,
}: {
  category?: AdminCategory;
  categories: AdminCategory[];
}) {
  const [state, action, pending] = useActionState(saveCategoryAction, IDLE);
  const [added, setAdded] = useState(0);
  const editing = category !== undefined;
  // A category cannot sit inside itself; the API also refuses deeper cycles.
  const parents = categories
    .filter((candidate) => candidate.id !== category?.id)
    .map((candidate) => ({ value: candidate.id, label: candidate.nameEn }));

  if (!editing && state.status === 'done' && state.at !== added) {
    setAdded(state.at);
  }

  return (
    <form
      key={editing ? category.id : added}
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      noValidate
      className="space-y-4"
    >
      {editing ? <input type="hidden" name="categoryId" value={category.id} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminInput
          label={CATEGORY_COPY.nameEn}
          name="nameEn"
          defaultValue={category?.nameEn}
          maxLength={NAME_MAX_LENGTH}
          required
        />
        <AdminInput
          label={CATEGORY_COPY.nameBn}
          name="nameBn"
          defaultValue={category?.nameBn}
          maxLength={NAME_MAX_LENGTH}
          required
        />
        <AdminInput
          label={CATEGORY_COPY.slug}
          name="slug"
          defaultValue={category?.slug}
          maxLength={SLUG_MAX_LENGTH}
          dir="ltr"
          required
        />
        <AdminSelect
          label={CATEGORY_COPY.parentLabel}
          name="parentId"
          defaultValue={category?.parentId ?? ''}
          options={parents}
          placeholder={CATEGORY_COPY.topLevel}
        />
        <AdminInput
          label={CATEGORY_COPY.imageUrl}
          name="imageUrl"
          defaultValue={category?.imageUrl ?? ''}
          inputMode="url"
          dir="ltr"
        />
        <AdminInput
          label={CATEGORY_COPY.sortOrder}
          name="sortOrder"
          defaultValue={String(category?.sortOrder ?? 0)}
          inputMode="numeric"
          hint={CATEGORY_COPY.sortHint}
        />
      </div>
      <StaffNotice state={state} done={editing ? CATEGORY_COPY.saved : CATEGORY_COPY.created} />
      <AdminSubmit
        label={editing ? CATEGORY_COPY.save : CATEGORY_COPY.create}
        pending={editing ? CATEGORY_COPY.saving : CATEGORY_COPY.creating}
        busy={pending}
      />
    </form>
  );
}

/** Switches a category off after a second press; the API refuses one that still has live products. */
export function DeactivateCategory({ category }: { category: AdminCategory }) {
  const [state, action, pending] = useActionState(deactivateCategoryAction, IDLE);
  const [confirming, setConfirming] = useState(false);
  const question = CATEGORY_COPY.deactivateConfirm.replace('{name}', category.nameEn);

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="categoryId" value={category.id} />
      {confirming ? (
        <div
          role="group"
          aria-label={question}
          className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-3"
        >
          <p className="text-sm text-red-900">{question}</p>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={pending} className={DANGER_BUTTON}>
              {CATEGORY_COPY.deactivateYes}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className={QUIET_BUTTON}>
              {CATEGORY_COPY.keep}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className={DANGER_BUTTON}>
          {CATEGORY_COPY.deactivate}
        </button>
      )}
      <StaffNotice state={state} done={CATEGORY_COPY.deactivated} />
    </form>
  );
}
