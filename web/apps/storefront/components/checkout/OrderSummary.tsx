'use client';

import { useTranslations } from 'next-intl';
import { useActionState, useId } from 'react';

import type { CartView } from '../../lib/cart/view';
import {
  type PlaceOrderState,
  placeOrderAction,
  type PromoState,
  previewPromoAction,
} from '../../lib/checkout/actions';
import type { PaymentMethod } from '../../lib/checkout/api';
import type { QuoteOutcome } from '../../lib/checkout/delivery';
import type { CheckoutErrorKey } from '../../lib/checkout/errors';
import { totalOf } from '../../lib/checkout/rules';
import { PLACE_ORDER_FORM_ID } from './formId';
import { PromoBox } from './PromoBox';
import { submitKeepingChoices } from './submitKeepingChoices';
import {
  CheckoutProblem,
  FreeDeliveryHint,
  PlaceButton,
  PlaceHints,
  SummaryHeading,
  SummaryLines,
  Totals,
  useChosenMethod,
} from './SummaryParts';

const PROMO_IDLE: PromoState = { status: 'idle' };
const PLACE_IDLE: PlaceOrderState = { status: 'idle' };

export interface OrderSummaryProps {
  cart: CartView;
  addressId: string | null;
  quote: QuoteOutcome | null;
  /** Why the order cannot be placed as the page stands (no hub, stock); `null` when it can. */
  blocker: CheckoutErrorKey | null;
  /** The methods the page's payment step offers for this order. */
  methods: readonly PaymentMethod[];
}

/**
 * The summary column: lines, promo code, totals and the place-order form. The totals are what
 * the shopper should expect; the API prices the order again when it is placed.
 */
export function OrderSummary({ cart, addressId, quote, blocker, methods }: OrderSummaryProps) {
  const t = useTranslations('checkout');
  const [promo, promoAction, checkingPromo] = useActionState(previewPromoAction, PROMO_IDLE);
  const [placed, placeAction, placing] = useActionState(placeOrderAction, PLACE_IDLE);
  const hintId = useId();
  const method = useChosenMethod(methods);
  const feePoysha = quote?.ok ? quote.quote.feePoysha : 0;
  const discountPoysha = promo.status === 'applied' ? promo.promo.discountPoysha : 0;
  const totalPoysha = totalOf(cart.subtotalPoysha, feePoysha, discountPoysha);
  const problem = placed.status === 'error' ? placed.error : blocker;

  return (
    <section
      aria-labelledby="summary-title"
      className="space-y-4 rounded-2xl border border-border bg-white p-5 lg:sticky lg:top-24"
    >
      <SummaryHeading itemCount={cart.itemCount} />
      <SummaryLines cart={cart} />
      <PromoBox
        state={promo}
        action={promoAction}
        pending={checkingPromo}
        subtotalPoysha={cart.subtotalPoysha}
        deliveryFeePoysha={feePoysha}
      />
      <Totals
        subtotalPoysha={cart.subtotalPoysha}
        quote={quote}
        promo={promo.status === 'applied' ? promo.promo : undefined}
        totalPoysha={totalPoysha}
      />
      <FreeDeliveryHint quote={quote} />
      <form
        id={PLACE_ORDER_FORM_ID}
        action={placeAction}
        onSubmit={(event) => submitKeepingChoices(event, placeAction)}
        noValidate
        className="space-y-3"
      >
        <input type="hidden" name="addressId" value={addressId ?? ''} />
        {promo.status === 'applied' ? (
          <input type="hidden" name="promotionCode" value={promo.promo.code} />
        ) : null}
        {cart.hasPriceChanges ? (
          <div className="space-y-2 rounded-xl bg-gold/10 px-3 py-2 text-sm text-ink">
            <p>{t('priceNotice')}</p>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium">
              <input type="checkbox" name="acceptPriceChanges" className="size-5 accent-brand" />
              {t('acceptPrices')}
            </label>
          </div>
        ) : null}
        <CheckoutProblem problem={problem} at={placed.status === 'error' ? placed.at : null} />
        <PlaceButton
          blocked={blocker !== null || !addressId}
          pending={placing}
          describedBy={quote?.ok ? hintId : undefined}
          method={method}
        />
        <PlaceHints hintId={hintId} method={method} totalPoysha={quote?.ok ? totalPoysha : null} />
      </form>
    </section>
  );
}
