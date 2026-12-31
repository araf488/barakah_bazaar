import { formatPoysha } from '@barakah/ui';
import { Mail, Pencil, Phone } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';

import { Link } from '../../../i18n/navigation';
import { placeLine } from '../../../lib/account/format';
import { totalOf } from '../../../lib/checkout/rules';
import type { GuestDetails } from '../../../lib/guest/details';
import { getGuestCheckout, guestBlocker } from '../../../lib/guest/getGuestCheckout';
import { GUEST_MAX_CASH_POYSHA, guestPaymentChoice } from '../../../lib/guest/rules';
import { getPaymentOffer } from '../../../lib/payments/methods';
import { GUEST_DETAILS_EDIT_PATH, ROUTES } from '../../../lib/routes';
import { DeliveryNote, DeliveryTimeStep, EmptyCheckout, Step } from '../CheckoutSteps';
import { PaymentChooser } from '../PaymentChooser';
import { GuestDetailsForm } from './GuestDetailsForm';
import { GuestOrderSummary } from './GuestOrderSummary';

const SIGN_IN = { pathname: ROUTES.signIn, query: { next: ROUTES.checkout } } as const;

/** An account is on offer, never in the way. */
function SignInOffer() {
  const t = useTranslations('checkout.guest');
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl border border-border bg-warm px-5 py-3">
      <p className="min-w-0 flex-1 basis-60 text-sm text-ink">{t('signInOffer')}</p>
      <Link
        href={SIGN_IN}
        className="inline-flex min-h-11 items-center rounded-xl border border-border bg-white px-4 text-sm font-semibold text-ink transition hover:border-brand hover:text-brand active:scale-[0.98]"
      >
        {t('signIn')}
      </Link>
    </div>
  );
}

/** Who takes the order and where, as saved, with the way back to change it. */
function SavedDetails({ details }: { details: GuestDetails }) {
  const t = useTranslations('checkout.guest');
  const { area = null, postCode = null, email } = details;
  return (
    <div className="flex items-start justify-between gap-4 rounded-2xl border-2 border-brand bg-white p-4">
      <div className="min-w-0 space-y-1 text-sm">
        <p className="font-semibold break-words text-ink">{details.recipientName}</p>
        <p className="break-words text-subtle">{placeLine({ ...details, area, postCode })}</p>
        <p className="flex items-center gap-2 text-ink">
          <Phone aria-hidden="true" size={14} className="shrink-0 text-brand" />
          <span dir="ltr">{details.phone}</span>
        </p>
        {email ? (
          <p className="flex items-center gap-2 text-ink">
            <Mail aria-hidden="true" size={14} className="shrink-0 text-brand" />
            <span dir="ltr" className="min-w-0 break-all">
              {email}
            </span>
          </p>
        ) : null}
      </div>
      <Link
        href={GUEST_DETAILS_EDIT_PATH}
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-brand transition hover:bg-warm"
      >
        <Pencil aria-hidden="true" size={14} />
        {t('change')}
      </Link>
    </div>
  );
}

/**
 * Checkout without an account: who takes the order and where, then the same delivery time,
 * payment and note as everybody. A cash order says that we call before packing it, and one too
 * large for cash says how else it can be had.
 */
export async function GuestCheckout({ editing }: { editing: boolean }) {
  const [data, offer, t, locale] = await Promise.all([
    getGuestCheckout(),
    getPaymentOffer(),
    getTranslations('checkout'),
    getLocale(),
  ]);
  const { cart, details, quote, slots } = data;
  const total = totalOf(cart.subtotalPoysha, quote?.ok ? quote.quote.feePoysha : 0, 0);
  const { cashTooLarge, ...payment } = guestPaymentChoice(offer, total);
  const showsForm = editing || !details;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="mb-8 font-display text-3xl font-semibold text-ink">{t('title')}</h1>
      {cart.lines.length === 0 ? (
        <EmptyCheckout failed={false} />
      ) : (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
          <div className="min-w-0 space-y-10">
            <SignInOffer />
            <Step id="address-title" title={t('address')}>
              {showsForm ? (
                <GuestDetailsForm details={details} />
              ) : (
                <SavedDetails details={details} />
              )}
            </Step>
            {showsForm ? null : (
              <>
                <Step id="slot-title" title={t('slotTitle')}>
                  <DeliveryTimeStep slots={slots} />
                </Step>
                <Step id="payment-title" title={t('paymentTitle')}>
                  <PaymentChooser {...payment}>
                    {cashTooLarge ? (
                      <p className="text-sm text-subtle">
                        {t('guest.cashLimit', { max: formatPoysha(GUEST_MAX_CASH_POYSHA, locale) })}
                      </p>
                    ) : null}
                  </PaymentChooser>
                </Step>
                <DeliveryNote />
              </>
            )}
          </div>
          <GuestOrderSummary
            cart={cart}
            quote={quote}
            blocker={showsForm ? 'noDetails' : guestBlocker(data, payment.methods.length > 0)}
            methods={payment.methods}
          />
        </div>
      )}
    </div>
  );
}
