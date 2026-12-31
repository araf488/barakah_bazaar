'use client';

import { formatCount, formatPoysha, pickLocalized } from '@barakah/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import type { CartView } from '../../lib/cart/view';
import type { PaymentMethod, PromotionPreview } from '../../lib/checkout/api';
import type { QuoteOutcome } from '../../lib/checkout/delivery';
import type { CheckoutErrorKey } from '../../lib/checkout/errors';
import { isOnlineMethod, parsePaymentMethod, usualMethod } from '../../lib/payments/rules';
import { ROUTES } from '../../lib/routes';
import { policyLink } from '../policies/policyLink';
import { PLACE_ORDER_FORM_ID } from './formId';

// The pieces of the summary column that every checkout shares, with an account or without.

const MINUS = '−';

/** The heading and how many items there are. */
export function SummaryHeading({ itemCount }: { itemCount: number }) {
  const t = useTranslations('checkout');
  return (
    <div className="flex items-baseline justify-between">
      <h2 id="summary-title" className="font-display text-xl font-semibold text-ink">
        {t('summaryTitle')}
      </h2>
      <span className="text-sm text-subtle">{t('items', { count: itemCount })}</span>
    </div>
  );
}

export function SummaryLines({ cart }: { cart: CartView }) {
  const t = useTranslations('checkout');
  const locale = useLocale();
  return (
    <ul className="divide-y divide-border">
      {cart.lines.map((line) => (
        <li key={line.key} className="flex justify-between gap-3 py-2 text-sm">
          <span className="min-w-0">
            <span className="block font-medium text-ink">
              {pickLocalized({ nameEn: line.nameEn, nameBn: line.nameBn }, locale).text}
            </span>
            <span className="text-subtle">
              {t('lineQuantity', {
                quantity: formatCount(line.quantity, locale),
                size: line.variantLabel,
              })}
            </span>
          </span>
          <span className="shrink-0 text-ink">
            {line.lineTotalPoysha === null ? null : formatPoysha(line.lineTotalPoysha, locale)}
          </span>
        </li>
      ))}
    </ul>
  );
}

interface TotalsProps {
  subtotalPoysha: number;
  /** `null` while there is no address to ask about; a failed quote is an outcome of its own. */
  quote: QuoteOutcome | null;
  /** A promo code that was applied, when there is one. */
  promo?: PromotionPreview | undefined;
  totalPoysha: number;
}

export function Totals({ subtotalPoysha, quote, promo, totalPoysha }: TotalsProps) {
  const t = useTranslations('checkout');
  const locale = useLocale();
  let delivery = t(quote ? 'deliveryUnknown' : 'deliveryAfterAddress');
  if (quote?.ok) {
    delivery = quote.quote.isFree ? t('deliveryFree') : formatPoysha(quote.quote.feePoysha, locale);
  }
  return (
    <dl className="space-y-1.5 text-sm">
      <div className="flex justify-between">
        <dt className="text-subtle">{t('subtotal')}</dt>
        <dd className="text-ink">{formatPoysha(subtotalPoysha, locale)}</dd>
      </div>
      <div className="flex justify-between">
        <dt className="text-subtle">{t('delivery')}</dt>
        <dd className="text-ink">{delivery}</dd>
      </div>
      {promo ? (
        <div className="flex justify-between">
          <dt className="text-subtle">{t('discount', { code: promo.code })}</dt>
          <dd className="text-brand">
            {MINUS}
            {formatPoysha(promo.discountPoysha, locale)}
          </dd>
        </div>
      ) : null}
      <div className="flex justify-between border-t border-border pt-2">
        <dt className="font-semibold text-ink">{t('total')}</dt>
        <dd className="font-display text-xl font-bold text-ink">
          {formatPoysha(totalPoysha, locale)}
        </dd>
      </div>
    </dl>
  );
}

interface PlaceButtonProps {
  blocked: boolean;
  pending: boolean;
  describedBy: string | undefined;
  method: PaymentMethod;
}

export function PlaceButton({ blocked, pending, describedBy, method }: PlaceButtonProps) {
  const t = useTranslations('checkout');
  return (
    <button
      type="submit"
      disabled={blocked || pending}
      aria-describedby={describedBy}
      className="flex min-h-12 w-full items-center justify-center rounded-2xl bg-brand px-6 font-semibold text-white shadow-lg shadow-brand/20 transition hover:bg-brand-light active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
    >
      {pending ? t('placing') : t(isOnlineMethod(method) ? 'placeOnline' : 'place')}
    </button>
  );
}

/** How much more buys free delivery, or nothing when it is free already or never is. */
export function FreeDeliveryHint({ quote }: { quote: QuoteOutcome | null }) {
  const t = useTranslations('checkout');
  const locale = useLocale();
  const shortfall = quote?.ok ? quote.quote.freeDeliveryShortfallPoysha : 0;
  return shortfall > 0 ? (
    <p className="rounded-xl bg-gold/10 px-3 py-2 text-sm text-ink">
      {t('freeDeliveryShortfall', { amount: formatPoysha(shortfall, locale) })}
    </p>
  ) : null;
}

/** Why the order cannot be placed, or was refused. `at` makes the same refusal speak up again. */
export function CheckoutProblem({
  problem,
  at,
}: {
  problem: CheckoutErrorKey | null;
  at: number | null;
}) {
  const t = useTranslations('checkout');
  return problem ? (
    <p
      key={at ?? problem}
      role="alert"
      className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
    >
      {t(`errors.${problem}`)}
    </p>
  ) : null;
}

/**
 * Under the button: what is paid and when, and the terms the order is placed on. The first is left
 * out while the delivery charge is unknown, since the total would be too low.
 */
export function PlaceHints({
  hintId,
  method,
  totalPoysha,
}: {
  hintId: string;
  method: PaymentMethod;
  totalPoysha: number | null;
}) {
  const t = useTranslations('checkout');
  const locale = useLocale();
  return (
    <>
      {totalPoysha === null ? null : (
        <p id={hintId} className="text-center text-xs text-subtle">
          {t(isOnlineMethod(method) ? 'placeHintOnline' : 'placeHint', {
            total: formatPoysha(totalPoysha, locale),
          })}
        </p>
      )}
      <p className="text-center text-xs leading-relaxed text-subtle">
        {t.rich('agree', {
          terms: policyLink(ROUTES.terms),
          refunds: policyLink(ROUTES.refunds),
        })}
      </p>
    </>
  );
}

/**
 * The payment method chosen on the page. The radios sit in the page's payment step, joined to the
 * place-order form by its id, so the summary listens for their changes on the document. When a
 * redraw takes the chosen method away its radio is gone, and the choice is the first one again: cash, wherever cash
 * is offered at all.
 */
export const useChosenMethod = (offered: readonly PaymentMethod[]): PaymentMethod => {
  const usual = usualMethod(offered);
  const [method, setMethod] = useState<PaymentMethod>(usual);
  if (method !== usual && !offered.includes(method)) {
    setMethod(usual);
  }
  useEffect(() => {
    const onChange = (event: Event) => {
      const field = event.target;
      if (
        field instanceof HTMLInputElement &&
        field.name === 'paymentMethod' &&
        field.form?.id === PLACE_ORDER_FORM_ID
      ) {
        setMethod(parsePaymentMethod(field.value));
      }
    };
    document.addEventListener('change', onChange);
    return () => document.removeEventListener('change', onChange);
  }, []);
  return method;
};
