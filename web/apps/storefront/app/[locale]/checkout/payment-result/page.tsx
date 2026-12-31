import { CircleAlert, CircleCheck, Clock } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { OnlinePayPanel } from '../../../../components/payments/OnlinePayPanel';
import { RefundNotice } from '../../../../components/payments/RefundNotice';
import type { StorefrontLocale } from '../../../../i18n/messages';
import { Link, redirect } from '../../../../i18n/navigation';
import { getCurrentUser } from '../../../../lib/auth/session';
import type { Order } from '../../../../lib/checkout/api';
import type { GuestOrder } from '../../../../lib/guest/api';
import { findGuestOrder, lastOrderProof } from '../../../../lib/guest/findOrder';
import { findOrderByNumber } from '../../../../lib/payments/findOrder';
import {
  type PaymentOutcome,
  type PaymentResultParams,
  parsePaymentResult,
} from '../../../../lib/payments/outcome';
import { type PayOffer, payOfferFor } from '../../../../lib/payments/payOffer';
import { owesCash, refundOnItsWay } from '../../../../lib/payments/rules';
import { orderPath, ROUTES } from '../../../../lib/routes';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ order?: string | string[]; outcome?: string | string[] }>;
}

export async function generateMetadata({ params }: Props) {
  const t = await getTranslations({ locale: (await params).locale as StorefrontLocale });
  return {
    title: `${t('payment.result.title')} · ${t('pdp.titleSuffix')}`,
    robots: { index: false, follow: false },
  };
}

/** An order of the signed-in shopper, or the one this browser placed without an account. */
type AnyOrder = Order | GuestOrder;

/** Where the shopper sees this order, or all of theirs when we could not tell which it was. */
const pageOf = (order: AnyOrder | null): string => {
  if (!order) {
    return ROUTES.orders;
  }
  return 'id' in order ? orderPath(order.id) : ROUTES.trackOrder;
};

/** The order just paid for, when it is the one this browser placed without an account. */
const guestOrderOf = async ({ orderNumber }: PaymentResultParams): Promise<GuestOrder | null> => {
  const proof = await lastOrderProof();
  if (!proof || proof.orderNumber !== orderNumber) {
    return null;
  }
  const found = await findGuestOrder(proof);
  return found.ok ? found.order : null;
};

/** How the page reads: the outcome, or `late` for money that came once the rider had set out with a cash order. */
type ResultView = PaymentOutcome | 'late';

/**
 * A tick for money received, a clock while the provider decides, a warning when it failed. A payment the
 * shopper cancelled is their own choice, not a fault, so its mark is quiet.
 */
const OUTCOME_ICON: Record<ResultView, { Icon: typeof CircleCheck; tone: string }> = {
  paid: { Icon: CircleCheck, tone: 'text-brand' },
  pending: { Icon: Clock, tone: 'text-gold' },
  late: { Icon: Clock, tone: 'text-gold' },
  failed: { Icon: CircleAlert, tone: 'text-red-700' },
  cancelled: { Icon: CircleAlert, tone: 'text-subtle' },
};

const LINK_BUTTON =
  'inline-flex min-h-12 items-center rounded-2xl border border-border bg-white px-6 font-semibold text-ink transition hover:border-brand hover:text-brand active:scale-[0.98]';

/** This page's own address with its query, so signing in brings the shopper back to it. */
const selfPath = ({ orderNumber, outcome }: PaymentResultParams): string =>
  `${ROUTES.paymentResult}?${new URLSearchParams({
    ...(orderNumber ? { order: orderNumber } : {}),
    outcome,
  })}`;

/** The outcomes that brought no money in. */
type NothingPaid = Extract<PaymentOutcome, 'failed' | 'cancelled'>;

const isNothingPaid = (outcome: ResultView): outcome is NothingPaid =>
  outcome === 'failed' || outcome === 'cancelled';

/**
 * Trying again makes sense only when the provider said the attempt did not complete and the order can
 * still be paid. While it is still deciding, a second attempt could take the money twice.
 */
const retryOffer = async (
  outcome: PaymentOutcome,
  order: AnyOrder | null,
): Promise<PayOffer | null> => (order && isNothingPaid(outcome) ? payOfferFor(order) : null);

/**
 * A cash order that nothing was paid for, yet has money going back, was paid too late. "The payment did
 * not go through" would be untrue: the shopper's card was charged.
 */
const viewOf = (outcome: PaymentOutcome, order: AnyOrder | null): ResultView =>
  order && isNothingPaid(outcome) && owesCash(order) && refundOnItsWay(order) ? 'late' : outcome;

/**
 * What to say about it. A paid order whose payment is still being checked does not move on yet, and a
 * cash order nothing was paid for is the cash order it was.
 */
const bodyOf = (view: ResultView, order: AnyOrder | null, guest: boolean) => {
  if (order && isNothingPaid(view) && owesCash(order)) {
    return `${view}.cashBody` as const;
  }
  if (guest && isNothingPaid(view)) {
    return `${view}.guestBody` as const;
  }
  return view === 'paid' && order?.paymentHeld ? 'paid.checking' : (`${view}.body` as const);
};

/**
 * Where the API's payment return route sends the shopper back to, with the order number and one word
 * for how the payment ended. The word comes from the provider and the ledger, never from the browser,
 * but it is still only shown, never acted on: the order page reads the order itself.
 */
export default async function PaymentResultPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const appLocale = locale as StorefrontLocale;
  setRequestLocale(appLocale);
  const result = parsePaymentResult(await searchParams);
  const guestOrder = await guestOrderOf(result);
  if (!guestOrder && !(await getCurrentUser())) {
    redirect({
      href: { pathname: ROUTES.signIn, query: { next: selfPath(result) } },
      locale: appLocale,
    });
    return null;
  }
  const [order, t] = await Promise.all([
    guestOrder ?? (result.orderNumber ? findOrderByNumber(result.orderNumber) : null),
    getTranslations('payment.result'),
  ]);
  const offer = await retryOffer(result.outcome, order);
  const view = viewOf(result.outcome, order);
  const { Icon, tone } = OUTCOME_ICON[view];

  return (
    <div className="mx-auto max-w-xl space-y-8 px-4 py-10 sm:px-6">
      <div className="space-y-3 text-center">
        <Icon aria-hidden="true" size={48} className={`mx-auto ${tone}`} />
        <h1 className="font-display text-3xl font-semibold text-ink">{t(`${view}.heading`)}</h1>
        {order ? (
          <p className="text-subtle">
            {t('order')}{' '}
            <span dir="ltr" className="whitespace-nowrap font-semibold text-ink">
              {order.orderNumber}
            </span>
          </p>
        ) : null}
        <p className="text-ink">{t(bodyOf(view, order, guestOrder !== null))}</p>
      </div>
      {order ? <RefundNotice refund={refundOnItsWay(order)} /> : null}
      {order ? (
        <OnlinePayPanel
          orderId={'id' in order ? order.id : null}
          totalPoysha={order.totalPoysha}
          offer={offer}
        />
      ) : (
        <p className="rounded-2xl bg-warm px-4 py-3 text-sm text-ink">{t('noOrder')}</p>
      )}
      <div className="text-center">
        <Link href={pageOf(order)} className={LINK_BUTTON}>
          {order ? t('seeOrder') : t('allOrders')}
        </Link>
      </div>
    </div>
  );
}
