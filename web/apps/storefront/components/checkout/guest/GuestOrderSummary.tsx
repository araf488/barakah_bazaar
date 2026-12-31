'use client';

import { useTranslations } from 'next-intl';
import { useActionState, useId } from 'react';

import { Link } from '../../../i18n/navigation';
import type { CartView } from '../../../lib/cart/view';
import type { PlaceOrderState } from '../../../lib/checkout/actions';
import type { PaymentMethod } from '../../../lib/checkout/api';
import type { QuoteOutcome } from '../../../lib/checkout/delivery';
import type { CheckoutErrorKey } from '../../../lib/checkout/errors';
import { totalOf } from '../../../lib/checkout/rules';
import { placeGuestOrderAction } from '../../../lib/guest/actions';
import { isOnlineMethod } from '../../../lib/payments/rules';
import { ROUTES } from '../../../lib/routes';
import { PLACE_ORDER_FORM_ID } from '../formId';
import { submitKeepingChoices } from '../submitKeepingChoices';
import {
  CheckoutProblem,
  FreeDeliveryHint,
  PlaceButton,
  PlaceHints,
  SummaryHeading,
  SummaryLines,
  Totals,
  useChosenMethod,
} from '../SummaryParts';

const IDLE: PlaceOrderState = { status: 'idle' };

interface GuestOrderSummaryProps {
  cart: CartView;
  quote: QuoteOutcome | null;
  /** Why the order cannot be placed as the page stands; `null` when it can. */
  blocker: CheckoutErrorKey | null;
  methods: readonly PaymentMethod[];
}

/**
 * The summary column of somebody without an account. The total shown travels with the order, and
 * the API refuses any other, so nobody owes a price they did not see. Promo codes need an account.
 */
export function GuestOrderSummary({ cart, quote, blocker, methods }: GuestOrderSummaryProps) {
  const t = useTranslations('checkout.guest');
  const [placed, action, placing] = useActionState(placeGuestOrderAction, IDLE);
  const hintId = useId();
  const needsDetails = blocker === 'noDetails';
  const showsPay = !needsDetails && quote?.ok === true;
  const method = useChosenMethod(methods);
  const totalPoysha = totalOf(cart.subtotalPoysha, quote?.ok ? quote.quote.feePoysha : 0, 0);
  const refused = placed.status === 'error' ? placed : null;
  // Details still to be filled in are asked for by the form itself, not reported as a fault.
  const problem = refused?.error ?? (needsDetails ? null : blocker);

  return (
    <section
      aria-labelledby="summary-title"
      className="space-y-4 rounded-2xl border border-border bg-white p-5 lg:sticky lg:top-24"
    >
      <SummaryHeading itemCount={cart.itemCount} />
      <SummaryLines cart={cart} />
      <p className="text-sm text-subtle">
        {t.rich('promo', {
          signIn: (chunks) => (
            <Link
              href={{ pathname: ROUTES.signIn, query: { next: ROUTES.checkout } }}
              className="font-semibold text-brand underline underline-offset-4"
            >
              {chunks}
            </Link>
          ),
        })}
      </p>
      <Totals subtotalPoysha={cart.subtotalPoysha} quote={quote} totalPoysha={totalPoysha} />
      <FreeDeliveryHint quote={quote} />
      <form
        id={PLACE_ORDER_FORM_ID}
        action={action}
        onSubmit={(event) => submitKeepingChoices(event, action)}
        noValidate
        className="space-y-3"
      >
        <input type="hidden" name="seenTotalPoysha" value={totalPoysha} />
        <CheckoutProblem problem={problem} at={refused?.at ?? null} />
        {needsDetails ? (
          <p id={hintId} className="rounded-xl bg-warm px-4 py-3 text-sm text-ink">
            {t('detailsFirst')}
          </p>
        ) : null}
        <PlaceButton
          blocked={blocker !== null}
          pending={placing}
          describedBy={needsDetails || showsPay ? hintId : undefined}
          method={method}
        />
        {isOnlineMethod(method) ? null : (
          <p className="rounded-xl bg-gold/10 px-3 py-2 text-sm text-ink">{t('weCall')}</p>
        )}
        <PlaceHints hintId={hintId} method={method} totalPoysha={showsPay ? totalPoysha : null} />
      </form>
    </section>
  );
}
