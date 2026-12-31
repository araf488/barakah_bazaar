import { formatPoysha } from '@barakah/ui';
import { CircleCheck } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';

import type { StorefrontLocale } from '../../i18n/messages';
import { Link } from '../../i18n/navigation';
import { forgetOrderAction } from '../../lib/guest/actions';
import type { GuestOrder } from '../../lib/guest/api';
import { trackableOrder } from '../../lib/guest/findOrder';
import { formatOrderDate } from '../../lib/orders/format';
import type { PaymentErrorKey } from '../../lib/payments/errors';
import type { PayOffer } from '../../lib/payments/payOffer';
import { owesCash, paymentWord, refundOnItsWay } from '../../lib/payments/rules';
import { ROUTES } from '../../lib/routes';
import { OrderItems, OrderTotals } from '../orders/OrderContents';
import { OrderStatusBadge } from '../orders/OrderStatusBadge';
import { OrderTimeline } from '../orders/OrderTimeline';
import { OnlinePayPanel } from '../payments/OnlinePayPanel';
import { PaymentCheckNotice } from '../payments/PaymentCheckNotice';
import { RefundNotice } from '../payments/RefundNotice';

const CARD = 'rounded-2xl border border-border bg-white p-5';
const CARD_HEADING = 'mb-2 text-sm font-semibold text-subtle';
const QUIET_BUTTON =
  'inline-flex min-h-11 items-center rounded-xl border border-border bg-white px-4 text-sm font-semibold text-ink transition hover:border-brand hover:text-brand active:scale-[0.98]';

/** Whether staff still have to call this shopper before their cash order is packed. */
const awaitsCall = (order: GuestOrder): boolean => order.status === 'PLACED' && owesCash(order);

/** The first thing after ordering: thanks, and what happens next. */
function JustPlaced({ order }: { order: GuestOrder }) {
  const t = useTranslations('track');
  return (
    <div className="space-y-3 text-center">
      <CircleCheck aria-hidden="true" size={48} className="mx-auto text-brand" />
      <h1 className="font-display text-3xl font-semibold text-ink">{t('placedHeading')}</h1>
      <p className="text-subtle">
        {t('number')}{' '}
        <span dir="ltr" className="font-semibold whitespace-nowrap text-ink">
          {order.orderNumber}
        </span>
      </p>
      <p className="mx-auto max-w-xl text-sm text-subtle">{t('keepNumber')}</p>
    </div>
  );
}

function Heading({ order }: { order: GuestOrder }) {
  const t = useTranslations('orders');
  const locale = useLocale() as StorefrontLocale;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
          {t('detail.title')}{' '}
          <span dir="ltr" className="whitespace-nowrap">
            {order.orderNumber}
          </span>
        </h1>
        <OrderStatusBadge status={order.status} />
      </div>
      <p className="text-sm text-subtle">
        {t('placedOn', { date: formatOrderDate(order.placedAt, locale) })}
      </p>
    </div>
  );
}

interface GuestOrderViewProps {
  order: GuestOrder;
  /** The shopper has only just placed it. */
  justPlaced: boolean;
  offer: PayOffer | null;
  paymentError: PaymentErrorKey | null;
}

/**
 * An order placed without an account: where it is, what is owed, a way to pay it online, and what
 * is in it. The name and the street are left out, as the API leaves them out: a number and a phone
 * are easier to come by than a password.
 */
export function GuestOrderView({ order, justPlaced, offer, paymentError }: GuestOrderViewProps) {
  const t = useTranslations('track');
  const common = useTranslations('orders.detail');
  const locale = useLocale() as StorefrontLocale;
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      {justPlaced ? <JustPlaced order={order} /> : <Heading order={order} />}
      {awaitsCall(order) ? (
        <p className="rounded-2xl bg-gold/10 px-4 py-3 text-sm font-medium text-ink">
          {t('weCall', { total: formatPoysha(order.totalPoysha, locale) })}
        </p>
      ) : null}
      <RefundNotice refund={refundOnItsWay(order)} />
      <PaymentCheckNotice held={order.paymentHeld} />
      <OnlinePayPanel
        orderId={null}
        totalPoysha={order.totalPoysha}
        offer={offer}
        initialError={paymentError}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
        <section
          aria-labelledby="tracking-title"
          className={`${CARD} min-w-0 space-y-4 self-start`}
        >
          <h2 id="tracking-title" className="font-display text-xl font-semibold text-ink">
            {common('tracking')}
          </h2>
          <OrderTimeline order={trackableOrder(order)} />
          <p className="border-t border-border pt-3 text-sm text-subtle">
            {t('changeIt')}{' '}
            <Link
              href={ROUTES.contact}
              className="font-semibold text-brand underline underline-offset-4"
            >
              {t('contact')}
            </Link>
          </p>
        </section>
        <div className="min-w-0 space-y-6">
          <section aria-labelledby="items-title" className={CARD}>
            <h2 id="items-title" className={CARD_HEADING}>
              {common('items')}
            </h2>
            <OrderItems items={order.items} />
            <div className="mt-3 border-t border-border pt-3">
              <OrderTotals order={order} />
            </div>
          </section>
          <section aria-labelledby="details-title" className={CARD}>
            <h2 id="details-title" className={CARD_HEADING}>
              {common('payment')}
            </h2>
            <p className="text-sm font-medium text-ink">
              {common(`paymentMethod.${order.paymentMethod}`)} ·{' '}
              {common(`paymentStatus.${paymentWord(order)}`)}
            </p>
            <h2 className={`${CARD_HEADING} mt-4 border-t border-border pt-4`}>
              {common('deliverTo')}
            </h2>
            <p className="text-sm text-ink">
              {order.unit}, {order.district}
            </p>
          </section>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Link href={ROUTES.products} className={QUIET_BUTTON}>
          {t('continue')}
        </Link>
        <form action={forgetOrderAction}>
          <button type="submit" className={QUIET_BUTTON}>
            {t('another')}
          </button>
        </form>
      </div>
    </div>
  );
}
