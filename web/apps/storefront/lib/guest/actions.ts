'use server';

import { refresh, revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { getLocale } from 'next-intl/server';

import type { StorefrontLocale } from '../../i18n/messages';
import { redirect } from '../../i18n/navigation';
import { addressFieldsOf, formField } from '../account/addressFields';
import { type AddressFieldError, checkAddress, normalizePhone } from '../account/rules';
import { callerFromAction } from '../auth/caller';
import { COOKIE_BASE } from '../auth/cookies';
import { GUEST_CART_COOKIE, parseGuestCart } from '../cart/guestCart';
import type { PlaceOrderState } from '../checkout/actions';
import type { CheckoutErrorKey } from '../checkout/errors';
import { MAX_NOTE_LENGTH } from '../checkout/rules';
import { parseSlotValue } from '../checkout/slots';
import type { OrderPaymentState } from '../payments/actions';
import { type PaymentErrorKey, paymentErrorFor } from '../payments/errors';
import { goToPayment } from '../payments/goToPayment';
import { getPaymentOffer } from '../payments/methods';
import { isNavigableUrl, isOnlineMethod, parsePaymentMethod } from '../payments/rules';
import { ROUTES } from '../routes';
import { guestApi, type GuestOrderInput } from './api';
import {
  GUEST_DETAILS_COOKIE,
  GUEST_DETAILS_MAX_AGE_SECONDS,
  type GuestDetails,
  parseGuestDetails,
  serializeGuestDetails,
} from './details';
import { isEmail } from './email';
import { guestErrorFor } from './errors';
import { linesToSend } from './getGuestCheckout';
import {
  LAST_ORDER_COOKIE,
  type OrderProof,
  parseLastOrder,
  parseOrderNumber,
  rememberOrder,
} from './lastOrder';

/** Message keys under `address.errors`, and `emailInvalid` under `checkout.guest`. */
export type GuestDetailsError = AddressFieldError | 'emailInvalid';

export type GuestDetailsState =
  { status: 'idle' } | { status: 'error'; error: GuestDetailsError; at: number };

/** Message keys under `track.errors`. */
export type TrackFormError = 'numberInvalid' | 'phoneInvalid';

export type TrackFormState =
  { status: 'idle' } | { status: 'error'; error: TrackFormError; at: number };

/** The checkout page as Next names it: its reads of the catalog are forgotten when a price moved. */
const CHECKOUT_PAGE = '/[locale]/checkout';

const go = async (href: string | { pathname: string; query: Record<string, string> }) =>
  redirect({ href, locale: (await getLocale()) as StorefrontLocale });

/**
 * Keeps who takes the order and where, then shows the checkout for that place. The request key is
 * new each time, so changed details are a new order and the same ones sent twice are not.
 */
export async function saveGuestDetailsAction(
  _prev: GuestDetailsState,
  form: FormData,
): Promise<GuestDetailsState> {
  const fields = addressFieldsOf(form);
  const email = formField(form, 'email');
  const invalid: GuestDetailsError | null =
    checkAddress({ ...fields, postCode: fields.postCode ?? '' }) ??
    (email && !isEmail(email) ? 'emailInvalid' : null);
  if (invalid) {
    return { status: 'error', error: invalid, at: Date.now() };
  }
  const details: GuestDetails = {
    ...fields,
    ...(email ? { email } : {}),
    requestKey: crypto.randomUUID(),
  };
  (await cookies()).set(GUEST_DETAILS_COOKIE, serializeGuestDetails(details), {
    ...COOKIE_BASE,
    maxAge: GUEST_DETAILS_MAX_AGE_SECONDS,
  });
  return go(ROUTES.checkout);
}

const placeRefusal = (error: CheckoutErrorKey): PlaceOrderState => ({
  status: 'error',
  error,
  at: Date.now(),
});

const totalSeen = (form: FormData): number => {
  const total = Number(formField(form, 'seenTotalPoysha') || Number.NaN);
  return Number.isInteger(total) && total >= 0 ? total : 0;
};

const orderInputOf = (
  form: FormData,
  details: GuestDetails,
  lines: GuestOrderInput['lines'],
  locale: string,
): GuestOrderInput => {
  const slot = parseSlotValue(formField(form, 'slot'));
  const customerNote = formField(form, 'customerNote').slice(0, MAX_NOTE_LENGTH);
  return {
    ...details,
    lines,
    language: locale === 'bn' ? 'BN' : 'EN',
    paymentMethod: parsePaymentMethod(form.get('paymentMethod')),
    seenTotalPoysha: totalSeen(form),
    ...(slot ? { deliverySlotId: slot.slotId, deliveryDate: slot.date } : {}),
    ...(customerNote ? { customerNote } : {}),
  };
};

/** Redraws the page a refusal was about; a moved price also has to be read afresh. */
const redraw = (error: CheckoutErrorKey): void => {
  if (error === 'totalChanged') {
    revalidatePath(CHECKOUT_PAGE, 'page');
  }
  refresh();
};

/** Opens the provider's page, or says why it would not open. */
const openPayment = async (proof: OrderProof): Promise<PaymentErrorKey> => {
  const started = await guestApi.pay(await callerFromAction(), proof);
  if (started.ok && isNavigableUrl(started.data.redirectUrl)) {
    return goToPayment(started.data.redirectUrl);
  }
  return started.ok ? 'gateway' : paymentErrorFor(started.status, started.message);
};

/**
 * Places an order for somebody without an account. Afterwards the basket and the typed details are
 * gone from the browser, which remembers only the order's number and phone, to show it by.
 */
export async function placeGuestOrderAction(
  _prev: PlaceOrderState,
  form: FormData,
): Promise<PlaceOrderState> {
  const jar = await cookies();
  const details = parseGuestDetails(jar.get(GUEST_DETAILS_COOKIE)?.value);
  const lines = linesToSend(parseGuestCart(jar.get(GUEST_CART_COOKIE)?.value));
  if (!details || lines.length === 0) {
    refresh();
    return placeRefusal(details ? 'cartEmpty' : 'noDetails');
  }
  const input = orderInputOf(form, details, lines, await getLocale());
  const online = isOnlineMethod(input.paymentMethod);
  if (online && !(await getPaymentOffer()).methods.includes(input.paymentMethod)) {
    refresh();
    return placeRefusal('onlineUnavailable');
  }
  const result = await guestApi.place(await callerFromAction(), input);
  if (!result.ok) {
    const error = guestErrorFor(result.status, result.message);
    redraw(error);
    return placeRefusal(error);
  }
  const proof = { orderNumber: result.data.orderNumber, phone: details.phone };
  jar.delete(GUEST_CART_COOKIE);
  jar.delete(GUEST_DETAILS_COOKIE);
  rememberOrder(jar, proof);
  // Without this the header keeps the old cart: the router reuses the layout across the redirect.
  revalidatePath('/', 'layout');
  const payment = online ? await openPayment(proof) : null;
  return go({
    pathname: ROUTES.trackOrder,
    query: { placed: '1', ...(payment ? { payment } : {}) },
  });
}

/**
 * Shows the order with this number and phone. It only checks how they are written: the page looks
 * the order up, so that one press is one of the look-ups the API counts.
 */
export async function trackOrderAction(
  _prev: TrackFormState,
  form: FormData,
): Promise<TrackFormState> {
  const orderNumber = parseOrderNumber(formField(form, 'orderNumber'));
  if (!orderNumber) {
    return { status: 'error', error: 'numberInvalid', at: Date.now() };
  }
  const proof = parseLastOrder(`${orderNumber}|${normalizePhone(formField(form, 'phone'))}`);
  if (!proof) {
    return { status: 'error', error: 'phoneInvalid', at: Date.now() };
  }
  rememberOrder(await cookies(), proof);
  return go(ROUTES.trackOrder);
}

/** Forgets the order this browser remembers, so another can be looked up. */
export async function forgetOrderAction(): Promise<void> {
  (await cookies()).delete(LAST_ORDER_COOKIE);
  await go(ROUTES.trackOrder);
}

/** Pays the remembered order online. The page redraws when it cannot: the order may have moved on. */
export async function payGuestOrderAction(): Promise<OrderPaymentState> {
  const proof = parseLastOrder((await cookies()).get(LAST_ORDER_COOKIE)?.value);
  const error = proof ? await openPayment(proof) : 'gone';
  refresh();
  return { status: 'error', error, at: Date.now() };
}
