import { formatPoysha } from '@barakah/ui';
import { useLocale, useTranslations } from 'next-intl';

import type { StorefrontLocale } from '../../i18n/messages';
import type { RefundOnItsWay } from '../../lib/payments/rules';

/**
 * Tells the shopper their money is coming back, why when the order was cancelled, and how much when
 * the API could say. No date is promised: the provider and the shopper's bank decide how long it takes.
 */
export function RefundNotice({ refund }: { refund: RefundOnItsWay | null }) {
  const t = useTranslations('payment.refund');
  const locale = useLocale() as StorefrontLocale;
  if (!refund) {
    return null;
  }
  return (
    <section
      aria-labelledby="refund-title"
      className="space-y-1 rounded-2xl border border-border bg-warm p-5"
    >
      <h2 id="refund-title" className="font-display text-xl font-semibold text-ink">
        {t('title')}
      </h2>
      {refund.poysha === null ? null : (
        <p className="font-semibold text-ink">{formatPoysha(refund.poysha, locale)}</p>
      )}
      <p className="text-sm text-ink">
        {t(refund.cancelled ? 'cancelled' : 'other')} {t('wait')}
      </p>
    </section>
  );
}
