import { formatPoysha } from '@barakah/ui';
import { Banknote, CreditCard, Smartphone } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import type { PaymentMethod } from '../../lib/checkout/api';
import type { OnlineAmountRange } from '../../lib/payments/api';
import type { OrderPaymentChoice } from '../../lib/payments/methods';
import { CASH_ON_DELIVERY, isOnlineMethod } from '../../lib/payments/rules';
import { PLACE_ORDER_FORM_ID } from './formId';

/** Banknotes for cash, a phone for the bKash wallet, a card for the page that takes several ways. */
const ICON = { CASH_ON_DELIVERY: Banknote, BKASH: Smartphone, SSLCOMMERZ: CreditCard } as const;
const LABEL_KEY = { CASH_ON_DELIVERY: 'cod', BKASH: 'bkash', SSLCOMMERZ: 'online' } as const;
const HINT_KEY = {
  CASH_ON_DELIVERY: 'codHint',
  BKASH: 'bkashHint',
  SSLCOMMERZ: 'onlineHint',
} as const;

/** Why paying online is missing for this order, so the shopper does not go looking for it. */
function OutsideRange({ range }: { range: OnlineAmountRange }) {
  const t = useTranslations('checkout');
  const locale = useLocale();
  return (
    <p className="text-sm text-subtle">
      {t('onlineRange', {
        min: formatPoysha(range.minPoysha, locale),
        max: formatPoysha(range.maxPoysha, locale),
      })}
    </p>
  );
}

/** Said while the online method is a test, so nobody takes it for a real payment. */
function TestModeNotice() {
  const t = useTranslations('checkout');
  return (
    <p className="rounded-xl bg-warm px-4 py-3 text-sm font-medium text-ink">
      {t('onlineTestMode')}
    </p>
  );
}

/** The one method there is: nothing to choose, so it is stated. */
function OnlyMethod({ method }: { method: PaymentMethod }) {
  const t = useTranslations('checkout');
  const Icon = ICON[method];
  return (
    <p className="flex items-center gap-3 rounded-2xl border-2 border-brand bg-white p-4">
      <Icon aria-hidden="true" size={22} className="shrink-0 text-brand" />
      <span>
        <span className="block font-semibold text-ink">{t(LABEL_KEY[method])}</span>
        <span className="block text-sm text-subtle">{t(HINT_KEY[method])}</span>
      </span>
      {/* The form takes an order without a method for a cash one. */}
      {method === CASH_ON_DELIVERY ? null : (
        <input type="hidden" name="paymentMethod" value={method} form={PLACE_ORDER_FORM_ID} />
      )}
    </p>
  );
}

interface PaymentChooserProps extends OrderPaymentChoice {
  /** Why a method the shopper may look for is missing, when it is not the order's size. */
  children?: ReactNode;
}

/**
 * How the shopper pays. With one method on offer there is nothing to choose, so it is stated, with
 * the reason when only this order's total rules another out; otherwise each method is a radio
 * joined to the place-order form, cash first.
 */
export function PaymentChooser({ methods, outsideRange, testMode, children }: PaymentChooserProps) {
  const t = useTranslations('checkout');
  const notice = testMode && methods.some(isOnlineMethod) ? <TestModeNotice /> : null;
  const [only, ...others] = methods;
  if (others.length === 0) {
    return (
      <div className="space-y-2">
        {only ? <OnlyMethod method={only} /> : null}
        {notice}
        {outsideRange ? <OutsideRange range={outsideRange} /> : null}
        {children}
      </div>
    );
  }
  return (
    <fieldset className="space-y-3">
      <legend className="sr-only">{t('methodLabel')}</legend>
      {methods.map((method) => {
        const Icon = ICON[method];
        return (
          <label
            key={method}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl border-2 border-border bg-white p-4 transition hover:border-brand/50 has-[:checked]:border-brand has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/30"
          >
            <input
              type="radio"
              name="paymentMethod"
              value={method}
              form={PLACE_ORDER_FORM_ID}
              defaultChecked={method === CASH_ON_DELIVERY}
              className="size-5 shrink-0 accent-brand"
            />
            <Icon aria-hidden="true" size={22} className="shrink-0 text-brand" />
            <span>
              <span className="block font-semibold text-ink">{t(LABEL_KEY[method])}</span>
              <span className="block text-sm text-subtle">{t(HINT_KEY[method])}</span>
            </span>
          </label>
        );
      })}
      {notice}
    </fieldset>
  );
}
