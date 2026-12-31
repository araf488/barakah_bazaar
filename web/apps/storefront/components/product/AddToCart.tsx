'use client';

import { Minus, Plus, ShoppingBag, Zap } from 'lucide-react';
import { formatCount } from '@barakah/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useActionState, useEffect, useId, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';

import { type AddToCartState, addToCartAction } from '../../lib/cart/actions';
import { BUY_NOW, NEXT_FIELD } from '../../lib/cart/buyNow';
import { MAX_QUANTITY_PER_LINE } from '../../lib/cart/guestCart';
import { openCart } from '../../lib/cartEvents';

const IDLE: AddToCartState = { status: 'idle' };
const STEP =
  'flex h-11 w-11 items-center justify-center rounded-lg font-bold transition hover:bg-white active:scale-90 disabled:opacity-40';

const STICKY =
  'flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-semibold whitespace-nowrap transition active:scale-95 max-[359px]:flex-1';
const SOLID = 'bg-brand text-white hover:bg-brand-light';
const OUTLINE = 'border-2 border-brand bg-white text-brand hover:bg-brand hover:text-white';

/** Adds the size and opens the cart, or adds it and goes straight to checkout. */
function SubmitButtons() {
  const t = useTranslations('cart');
  const { pending } = useFormStatus();
  const shape =
    'flex min-h-12 items-center justify-center gap-2 rounded-2xl px-4 font-semibold transition active:scale-[0.98] disabled:opacity-70';
  return (
    <div className="grid grid-cols-2 gap-3">
      <button type="submit" disabled={pending} className={`${shape} ${OUTLINE}`}>
        <ShoppingBag aria-hidden="true" size={18} className="shrink-0" />
        {pending ? t('adding') : t('add')}
      </button>
      <button
        type="submit"
        name={NEXT_FIELD}
        value={BUY_NOW}
        disabled={pending}
        className={`${shape} ${SOLID} shadow-lg shadow-brand/20`}
      >
        <Zap aria-hidden="true" size={18} className="shrink-0" />
        {t('buyNow')}
      </button>
    </div>
  );
}

/** What stands where the buttons would, for a size nobody can buy now. */
function SoldOut() {
  const t = useTranslations('cart');
  return (
    <p className="rounded-2xl border border-border bg-warm px-4 py-3.5 text-center text-sm text-ink">
      <span className="font-semibold">{t('soldOut')}</span> {t('soldOutHint')}
    </p>
  );
}

/** Below the header and above the phone's bottom navigation: what a shopper can really see. */
const VISIBLE_AREA = '0px 0px -72px 0px';

/**
 * Quantity and "Add to cart" for the selected size. Works for guests too (their cart lives in a
 * cookie until they sign in). On success the cart drawer opens, so the shopper sees what changed,
 * and the quantity goes back to one so the next add is not silently doubled.
 */
export function AddToCart(props: AddToCartProps) {
  return props.inStock ? <AddForm {...props} /> : <SoldOut />;
}

interface AddToCartProps {
  slug: string;
  variantId: string;
  /** The selected size's price, repeated in the sticky bar. */
  priceLabel: string;
  /** Whether this size can be bought at all. */
  inStock: boolean;
}

function AddForm({ slug, variantId, priceLabel }: AddToCartProps) {
  const t = useTranslations('cart');
  const locale = useLocale();
  const [state, action] = useActionState(addToCartAction, IDLE);
  const [quantity, setQuantity] = useState(1);
  const formId = useId();
  const mainRef = useRef<HTMLDivElement>(null);
  const [mainOutOfView, setMainOutOfView] = useState(false);

  // Phones: while the main buttons are out of sight, a bar with the price and the same buttons
  // sticks above the bottom navigation, so a long product page never loses its action.
  useEffect(() => {
    const target = mainRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setMainOutOfView(entry ? !entry.isIntersecting : false),
      { rootMargin: VISIBLE_AREA },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (state.status === 'added') {
      setQuantity(1);
      openCart();
    }
  }, [state]);

  return (
    <form id={formId} action={action} className="space-y-3">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="variantId" value={variantId} />
      <input type="hidden" name="quantity" value={quantity} />
      <div ref={mainRef} className="space-y-3">
        <div
          role="group"
          aria-label={t('quantity')}
          className="flex w-fit items-center rounded-xl border border-border bg-warm p-0.5"
        >
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            disabled={quantity <= 1}
            aria-label={t('fewer')}
            className={STEP}
          >
            <Minus aria-hidden="true" size={14} />
          </button>
          <span aria-live="polite" className="w-10 text-center font-semibold">
            {formatCount(quantity, locale)}
          </span>
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.min(MAX_QUANTITY_PER_LINE, q + 1))}
            disabled={quantity >= MAX_QUANTITY_PER_LINE}
            aria-label={t('more')}
            className={STEP}
          >
            <Plus aria-hidden="true" size={14} />
          </button>
        </div>
        <SubmitButtons />
      </div>
      {state.status === 'error' ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {t(`errors.${state.error}`)}
        </p>
      ) : null}
      {state.status === 'added' ? (
        <p role="status" className="sr-only">
          {t('added')}
        </p>
      ) : null}
      {mainOutOfView ? (
        <div
          data-sticky-buy
          className="fixed inset-x-0 bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-30 flex animate-slide-up items-center gap-2 border-t border-border bg-white/95 px-4 py-2 backdrop-blur-md md:hidden"
        >
          <span className="mr-auto font-display text-lg font-bold text-brand max-[359px]:hidden">
            {priceLabel}
          </span>
          <button type="submit" form={formId} className={`${STICKY} ${OUTLINE}`}>
            {t('add')}
          </button>
          <button
            type="submit"
            form={formId}
            name={NEXT_FIELD}
            value={BUY_NOW}
            className={`${STICKY} ${SOLID}`}
          >
            {t('buyNow')}
          </button>
        </div>
      ) : null}
    </form>
  );
}
