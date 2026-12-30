import { formatPoysha } from '@barakah/ui';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { OrderItems, OrderTotals } from '../../../../../components/orders/OrderContents';
import { OnlinePayPanel } from '../../../../../components/payments/OnlinePayPanel';
import type { StorefrontLocale } from '../../../../../i18n/messages';
import { Link, redirect } from '../../../../../i18n/navigation';
import { getCurrentUser } from '../../../../../lib/auth/session';
import type { Order } from '../../../../../lib/checkout/api';
import { getOrder } from '../../../../../lib/checkout/getOrder';
import { payOfferFor } from '../../../../../lib/payments/payOffer';
import { isOnlineMethod } from '../../../../../lib/payments/rules';
import { orderPath, orderPayPath, ROUTES } from '../../../../../lib/routes';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: string; id: string }>;
}

export async function generateMetadata({ params }: Props) {
  const t = await getTranslations({ locale: (await params).locale as StorefrontLocale });
  return {
    title: `${t('payment.page.title')} · ${t('pdp.titleSuffix')}`,
    robots: { index: false, follow: false },
  };
}

const CARD = 'rounded-2xl border border-border bg-white p-5';

/** Why there is nothing to pay here: an emailed link is often opened after the order has moved on. */
const settledLineKey = (order: Order) => {
  if (order.status === 'CANCELLED' || order.status === 'REFUNDED') {
    return 'payment.errors.notPayable' as const;
  }
  if (order.paymentStatus !== 'PAID') {
    return 'checkout.placed.payOnDelivery' as const;
  }
  return isOnlineMethod(order.paymentMethod)
    ? ('payment.paidOnline' as const)
    : ('payment.errors.alreadyPaid' as const);
};

/**
 * Where the order emails send a shopper to pay: what the order costs and the button that opens the
 * provider's page. Opening this page starts no payment, so a reload, the back button or a mail
 * scanner never uses up an attempt. Somebody else's order is a 404.
 */
export default async function OrderPayPage({ params }: Props) {
  const { locale, id } = await params;
  const appLocale = locale as StorefrontLocale;
  setRequestLocale(appLocale);
  if (!(await getCurrentUser())) {
    redirect({
      href: { pathname: ROUTES.signIn, query: { next: orderPayPath(id) } },
      locale: appLocale,
    });
    return null;
  }
  const [order, t] = await Promise.all([getOrder(id), getTranslations()]);
  if (!order) {
    notFound();
  }
  const offer = await payOfferFor(order);

  return (
    <div className="mx-auto max-w-xl space-y-6 px-4 py-10 sm:px-6">
      <div className="space-y-2">
        <h1 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
          {t('payment.page.title')}
        </h1>
        <p className="text-subtle">
          {t('payment.result.order')}{' '}
          <span dir="ltr" className="whitespace-nowrap font-semibold text-ink">
            {order.orderNumber}
          </span>
        </p>
      </div>
      <OnlinePayPanel orderId={order.id} totalPoysha={order.totalPoysha} offer={offer} />
      {offer ? null : (
        <p className="rounded-2xl bg-warm px-4 py-3 text-sm font-medium text-ink">
          {t(settledLineKey(order), { total: formatPoysha(order.totalPoysha, appLocale) })}
        </p>
      )}
      <section aria-labelledby="items-title" className={CARD}>
        <h2 id="items-title" className="mb-2 text-sm font-semibold text-subtle">
          {t('checkout.placed.items')}
        </h2>
        <OrderItems items={order.items} />
        <div className="mt-3 border-t border-border pt-3">
          <OrderTotals order={order} />
        </div>
      </section>
      <Link
        href={orderPath(order.id)}
        className="inline-flex min-h-11 items-center rounded-xl border border-border bg-white px-4 text-sm font-semibold text-ink transition hover:border-brand hover:text-brand active:scale-[0.98]"
      >
        {t('payment.result.seeOrder')}
      </Link>
    </div>
  );
}
