import { getTranslations, setRequestLocale } from 'next-intl/server';

import { GuestOrderView } from '../../../components/track/GuestOrderView';
import { TrackOrderForm } from '../../../components/track/TrackOrderForm';
import type { StorefrontLocale } from '../../../i18n/messages';
import { Link } from '../../../i18n/navigation';
import { findGuestOrder, type FoundOrder, lastOrderProof } from '../../../lib/guest/findOrder';
import { type OrderProof, parseOrderNumber } from '../../../lib/guest/lastOrder';
import { parsePaymentErrorKey } from '../../../lib/payments/errors';
import { payOfferFor } from '../../../lib/payments/payOffer';
import { ROUTES } from '../../../lib/routes';

export const dynamic = 'force-dynamic';

type SearchValue = string | string[] | undefined;

interface Props {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ order?: SearchValue; placed?: SearchValue; payment?: SearchValue }>;
}

export async function generateMetadata({ params }: Props) {
  const t = await getTranslations({ locale: (await params).locale as StorefrontLocale });
  return {
    title: `${t('track.title')} · ${t('pdp.titleSuffix')}`,
    robots: { index: false, follow: false },
  };
}

const first = (value: SearchValue): string => (Array.isArray(value) ? value[0] : value) ?? '';

/** The remembered order, unless the link names another: that one still needs its phone number. */
const lookUp = async (
  proof: OrderProof | null,
  wanted: string | null,
): Promise<FoundOrder | null> =>
  proof && (!wanted || wanted === proof.orderNumber) ? findGuestOrder(proof) : null;

/**
 * Where an order placed without an account is followed. It shows the one this browser placed or
 * looked up last; everybody else gives the order number and the phone it was placed with. A
 * message about the order links here with its number, never with the phone.
 */
export default async function TrackOrderPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale as StorefrontLocale);
  const search = await searchParams;
  const wanted = parseOrderNumber(first(search.order));
  const proof = await lastOrderProof();
  const found = await lookUp(proof, wanted);
  if (found?.ok) {
    return (
      <GuestOrderView
        order={found.order}
        justPlaced={first(search.placed) !== ''}
        offer={await payOfferFor(found.order)}
        paymentError={parsePaymentErrorKey(first(search.payment))}
      />
    );
  }
  const t = await getTranslations('track');
  const tried = found ? proof : null;
  return (
    <div className="mx-auto max-w-xl space-y-6 px-4 py-10 sm:px-6">
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-semibold text-ink">{t('title')}</h1>
        <p className="text-subtle">{t('intro')}</p>
      </div>
      <TrackOrderForm
        key={`${wanted ?? ''}${tried?.orderNumber ?? ''}`}
        orderNumber={wanted ?? tried?.orderNumber ?? ''}
        phone={tried?.phone ?? ''}
        initialError={found ? found.error : null}
      />
      <p className="text-sm text-subtle">
        {t('haveAccount')}{' '}
        <Link
          href={ROUTES.orders}
          className="inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4"
        >
          {t('myOrders')}
        </Link>
      </p>
    </div>
  );
}
