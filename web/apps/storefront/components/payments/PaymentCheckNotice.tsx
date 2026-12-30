import { useTranslations } from 'next-intl';

/**
 * Tells the shopper why a paid order is not being packed yet. It says that we look at the payment,
 * never that the provider warned about it: most such payments are genuine.
 */
export function PaymentCheckNotice({ held }: { held: boolean }) {
  const t = useTranslations('payment.check');
  if (!held) {
    return null;
  }
  return (
    <section
      aria-labelledby="payment-check-title"
      className="space-y-1 rounded-2xl border border-border bg-warm p-5"
    >
      <h2 id="payment-check-title" className="font-display text-xl font-semibold text-ink">
        {t('title')}
      </h2>
      <p className="text-sm text-ink">{t('body')}</p>
    </section>
  );
}
