import { formatCount, formatPoysha } from '@barakah/ui';
import { useLocale, useTranslations } from 'next-intl';

import { dateLocaleOf, DHAKA_TIME_ZONE } from '../../lib/dates';
import type { AnnouncedPromotion } from '../../lib/promotions/announced';
import { CopyCodeButton } from './CopyCodeButton';

const formatEnd = (iso: string, locale: string): string =>
  new Intl.DateTimeFormat(dateLocaleOf(locale), {
    day: 'numeric',
    month: 'long',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: DHAKA_TIME_ZONE,
  }).format(new Date(iso));

/** What the code takes off, in the reader's language. */
function useWorth({ type, value, maxDiscountPoysha }: AnnouncedPromotion): string {
  const t = useTranslations('offers');
  const locale = useLocale();
  if (type === 'FREE_DELIVERY') {
    return t('freeDelivery');
  }
  if (type === 'FIXED_AMOUNT') {
    return t('amount', { amount: formatPoysha(value, locale) });
  }
  const percent = formatCount(value, locale);
  return maxDiscountPoysha === null
    ? t('percent', { percent })
    : t('percentCapped', { percent, amount: formatPoysha(maxDiscountPoysha, locale) });
}

/** Every condition checkout will hold the shopper to, so a code is not refused by surprise. */
function Terms({ promotion }: { promotion: AnnouncedPromotion }) {
  const t = useTranslations('offers');
  const locale = useLocale();
  const { minSubtotalPoysha, perCustomerLimit, endsAt } = promotion;
  const terms = [
    minSubtotalPoysha > 0
      ? t('minimum', { amount: formatPoysha(minSubtotalPoysha, locale) })
      : null,
    perCustomerLimit === null ? null : t('perCustomer', { count: perCustomerLimit }),
    endsAt === null ? null : t('ends', { date: formatEnd(endsAt, locale) }),
  ].filter((term) => term !== null);

  return terms.length === 0 ? null : (
    <ul className="mt-1 text-sm text-subtle">
      {terms.map((term) => (
        <li key={term}>{term}</li>
      ))}
    </ul>
  );
}

function PromoCode({ promotion }: { promotion: AnnouncedPromotion }) {
  const locale = useLocale();
  const worth = useWorth(promotion);

  return (
    <li className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-white p-4">
      <div>
        <p className="text-sm text-subtle">
          {locale === 'bn' && promotion.nameBn ? promotion.nameBn : promotion.nameEn}
        </p>
        <p className="font-display text-xl leading-snug font-semibold text-ink">{worth}</p>
        <Terms promotion={promotion} />
      </div>
      <div className="flex items-center justify-between gap-3 rounded-xl bg-warm p-2 pl-4">
        <strong className="min-w-0 font-semibold tracking-wider break-all text-brand select-all">
          {promotion.code}
        </strong>
        <CopyCodeButton code={promotion.code} />
      </div>
    </li>
  );
}

/** The promo codes anyone may use now, or nothing when there are none. */
export function PromoCodes({
  promotions,
  heading: Heading = 'h2',
}: {
  promotions: AnnouncedPromotion[];
  /** One level below the heading it sits under. */
  heading?: 'h2' | 'h3';
}) {
  const t = useTranslations('offers');
  if (promotions.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="promo-codes-title" className="mb-8">
      <Heading id="promo-codes-title" className="font-display text-xl text-ink">
        {t('codesTitle')}
      </Heading>
      <p className="mt-1 mb-4 text-sm text-subtle">{t('codesHint')}</p>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {promotions.map((promotion) => (
          <PromoCode key={promotion.code} promotion={promotion} />
        ))}
      </ul>
    </section>
  );
}
