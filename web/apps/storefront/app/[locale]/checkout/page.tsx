import { getTranslations, setRequestLocale } from 'next-intl/server';

import { AddressBook } from '../../../components/account/AddressBook';
import { AddressChooser } from '../../../components/checkout/AddressChooser';
import {
  ALERT,
  DeliveryNote,
  DeliveryTimeStep,
  EmptyCheckout,
  Step,
} from '../../../components/checkout/CheckoutSteps';
import { GuestCheckout } from '../../../components/checkout/guest/GuestCheckout';
import { OrderSummary } from '../../../components/checkout/OrderSummary';
import { PaymentChooser } from '../../../components/checkout/PaymentChooser';
import type { StorefrontLocale } from '../../../i18n/messages';
import { Link } from '../../../i18n/navigation';
import { getCurrentUser } from '../../../lib/auth/session';
import { checkoutBlocker } from '../../../lib/checkout/blocker';
import { type CheckoutData, getCheckout } from '../../../lib/checkout/getCheckout';
import { totalOf } from '../../../lib/checkout/rules';
import { getPaymentOffer, paymentChoiceFor } from '../../../lib/payments/methods';
import { EDIT_DETAILS, ROUTES } from '../../../lib/routes';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ address?: string | string[]; edit?: string | string[] }>;
}

export async function generateMetadata({ params }: Props) {
  const t = await getTranslations({ locale: (await params).locale as StorefrontLocale });
  return {
    title: `${t('checkout.title')} · ${t('pdp.titleSuffix')}`,
    robots: { index: false, follow: false },
  };
}

async function AddressStep({ data }: { data: CheckoutData }) {
  const t = await getTranslations('checkout');
  if (data.addresses === null) {
    return (
      <p role="alert" className={ALERT}>
        {t('addressLoadError')}
      </p>
    );
  }
  if (!data.selected) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-subtle">{t('addFirstAddress')}</p>
        <AddressBook addresses={[]} />
      </div>
    );
  }
  return (
    <>
      <AddressChooser addresses={data.addresses} selectedId={data.selected.id} />
      <Link
        href={ROUTES.account}
        className="inline-flex min-h-11 items-center text-sm font-medium text-brand underline-offset-4 hover:underline"
      >
        {t('manageAddresses')}
      </Link>
    </>
  );
}

/**
 * What the order comes to before any promo code, which is typed after this page is drawn. The API
 * checks the final total when the order is placed, and says so if a code moved it out of range.
 */
const totalBeforePromo = ({ cart, quote }: CheckoutData): number =>
  totalOf(cart.subtotalPoysha, quote?.ok ? quote.quote.feePoysha : 0, 0);

/**
 * Checkout. Somebody without an account gets the guest's; a signed-in shopper this one: address,
 * delivery time, payment (cash on delivery, and online when the API offers it for an order of this
 * size) and a note on the left; the summary and the place-order form on the right (below on a phone).
 */
export default async function CheckoutPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const appLocale = locale as StorefrontLocale;
  setRequestLocale(appLocale);
  const { address, edit } = await searchParams;
  if (!(await getCurrentUser())) {
    return <GuestCheckout editing={edit === EDIT_DETAILS} />;
  }
  const [data, offer, t] = await Promise.all([
    getCheckout(typeof address === 'string' ? address : undefined),
    getPaymentOffer(),
    getTranslations('checkout'),
  ]);
  const payment = paymentChoiceFor(offer, totalBeforePromo(data));

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="mb-8 font-display text-3xl font-semibold text-ink">{t('title')}</h1>
      {data.cart.status === 'error' || data.cart.lines.length === 0 ? (
        <EmptyCheckout failed={data.cart.status === 'error'} />
      ) : (
        <div className="grid gap-8 lg:grid-cols-[1fr_380px] lg:items-start">
          <div className="space-y-10">
            <Step id="address-title" title={t('address')}>
              <AddressStep data={data} />
            </Step>
            {data.selected ? (
              <>
                <Step id="slot-title" title={t('slotTitle')}>
                  <DeliveryTimeStep slots={data.slots} />
                </Step>
                <Step id="payment-title" title={t('paymentTitle')}>
                  <PaymentChooser {...payment} />
                </Step>
                <DeliveryNote />
              </>
            ) : null}
          </div>
          <OrderSummary
            cart={data.cart}
            addressId={data.selected?.id ?? null}
            quote={data.quote}
            blocker={checkoutBlocker(data)}
            methods={payment.methods}
          />
        </div>
      )}
    </div>
  );
}
