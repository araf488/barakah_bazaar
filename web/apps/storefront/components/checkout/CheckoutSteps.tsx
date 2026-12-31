import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';

import { Link } from '../../i18n/navigation';
import type { SlotsOutcome } from '../../lib/checkout/delivery';
import { MAX_NOTE_LENGTH } from '../../lib/checkout/rules';
import { ROUTES } from '../../lib/routes';
import { PLACE_ORDER_FORM_ID } from './formId';
import { SlotPicker } from './SlotPicker';

// The steps of the checkout page that are the same with an account and without one.

const NOTICE =
  'rounded-2xl border border-border bg-white px-6 py-10 text-center text-sm text-subtle';
export const ALERT = 'rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800';

/** One numberless step of the page, under its own heading. */
export function Step({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h2 id={id} className="font-display text-xl font-semibold text-ink">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** The delivery windows, or why there are none to offer. */
export async function DeliveryTimeStep({ slots }: { slots: SlotsOutcome | null }) {
  const t = await getTranslations('checkout');
  if (!slots) {
    return null;
  }
  if (!slots.ok) {
    return (
      <p role="alert" className={ALERT}>
        {t(`errors.${slots.error}`)}
      </p>
    );
  }
  return <SlotPicker slots={slots.slots} />;
}

/** What the rider should know, joined to the place-order form. */
export async function DeliveryNote() {
  const t = await getTranslations('checkout');
  return (
    <div className="space-y-1">
      <label htmlFor="customer-note" className="text-sm font-medium text-ink">
        {t('noteLabel')}
      </label>
      <textarea
        id="customer-note"
        name="customerNote"
        form={PLACE_ORDER_FORM_ID}
        rows={3}
        maxLength={MAX_NOTE_LENGTH}
        aria-describedby="customer-note-hint"
        className="w-full rounded-xl border border-border bg-white px-3 py-2 text-sm text-ink outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20"
      />
      <p id="customer-note-hint" className="text-xs text-subtle">
        {t('noteHint')}
      </p>
    </div>
  );
}

/** The page with nothing to buy on it. */
export async function EmptyCheckout({ failed }: { failed: boolean }) {
  const t = await getTranslations('checkout');
  if (failed) {
    return (
      <p role="alert" className={NOTICE}>
        {t('cartLoadError')}
      </p>
    );
  }
  return (
    <div className={`${NOTICE} space-y-4`}>
      <p>{t('empty')}</p>
      <Link
        href={ROUTES.products}
        className="inline-flex min-h-11 items-center rounded-full border-2 border-brand px-6 text-sm font-semibold text-brand transition hover:bg-brand hover:text-white active:scale-95"
      >
        {t('emptyAction')}
      </Link>
    </div>
  );
}
