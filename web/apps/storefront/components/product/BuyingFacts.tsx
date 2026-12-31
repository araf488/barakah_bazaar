import { formatPoysha, LocalizedName } from '@barakah/ui';
import { ChevronDown, type LucideIcon, RotateCcw, Truck, Wallet } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { Link } from '../../i18n/navigation';
import { type DeliveryRate, feeRange } from '../../lib/delivery/rates';
import { ROUTES } from '../../lib/routes';

function Fact({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <Icon aria-hidden="true" size={18} className="mt-0.5 shrink-0 text-brand" />
      <div className="min-w-0 flex-1">{children}</div>
    </li>
  );
}

function RateLine({ rate }: { rate: DeliveryRate }) {
  const t = useTranslations('pdp.facts');
  const locale = useLocale();
  return (
    <li className="flex flex-wrap justify-between gap-x-4 border-t border-border py-2">
      <LocalizedName entity={{ nameEn: rate.nameEn, nameBn: rate.nameBn ?? '' }} locale={locale} />
      <span className="text-right">
        <span className="font-semibold text-ink">
          {rate.feePoysha === 0 ? t('free') : formatPoysha(rate.feePoysha, locale)}
        </span>
        {rate.feePoysha > 0 && rate.freeAbovePoysha !== null ? (
          <span className="block text-xs text-subtle">
            {t('freeFrom', { amount: formatPoysha(rate.freeAbovePoysha, locale) })}
          </span>
        ) : null}
      </span>
    </li>
  );
}

/** The lowest fee as the summary; each area's own under it, for whoever wants to look theirs up. */
function DeliveryCost({ rates }: { rates: DeliveryRate[] }) {
  const t = useTranslations('pdp.facts');
  const locale = useLocale();
  const range = feeRange(rates);
  if (!range) {
    return null;
  }
  const fee = formatPoysha(range.lowest, locale);

  return (
    <Fact icon={Truck}>
      <details className="group">
        <summary className="-my-3 flex min-h-11 list-none items-center justify-between gap-2 py-2 font-semibold text-ink [&::-webkit-details-marker]:hidden">
          {range.varies ? t('deliveryFrom', { fee }) : t('delivery', { fee })}
          <span className="flex items-center gap-1 text-xs font-semibold text-brand">
            {t('byArea')}
            <ChevronDown
              aria-hidden="true"
              size={16}
              className="transition-transform group-open:rotate-180"
            />
          </span>
        </summary>
        <ul className="mt-4 mb-1">
          {rates.map((rate) => (
            <RateLine key={rate.nameEn} rate={rate} />
          ))}
        </ul>
      </details>
    </Fact>
  );
}

interface BuyingFactsProps {
  rates: DeliveryRate[];
  takesOnline: boolean;
  /** Fresh, chilled and frozen food has a day to be reported, everything else three. */
  isPerishable: boolean;
}

/**
 * What a shopper asks before buying: what delivery costs, how to pay, and what happens if
 * something is wrong. The times are the refund policy's (lib/policies/refunds.ts).
 */
export function BuyingFacts({ rates, takesOnline, isPerishable }: BuyingFactsProps) {
  const t = useTranslations('pdp.facts');

  return (
    <section
      aria-label={t('title')}
      className="rounded-2xl border border-border bg-white text-sm text-ink/80"
    >
      <ul className="divide-y divide-border">
        <DeliveryCost rates={rates} />
        <Fact icon={Wallet}>{takesOnline ? t('payEither') : t('payCash')}</Fact>
        <Fact icon={RotateCcw}>
          <p>{isPerishable ? t('problemFresh') : t('problem')}</p>
          <Link
            href={ROUTES.refunds}
            className="-mb-3 inline-flex min-h-11 items-center font-semibold text-brand underline-offset-4 hover:underline"
          >
            {t('policy')}
          </Link>
        </Fact>
      </ul>
    </section>
  );
}
