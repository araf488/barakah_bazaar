'use client';

import { formatCount, pickLocalized } from '@barakah/ui';
import { RotateCcw } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useActionState } from 'react';

import type { ReorderShortfall } from '../../lib/cart/api';
import { openCart } from '../../lib/cartEvents';
import { reorderAction, type ReorderState } from '../../lib/orders/actions';

const IDLE: ReorderState = { status: 'idle' };

const BUTTON =
  'inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition active:scale-[0.98]';

/** What could not be added, and how many of the rest made it. */
function Shortfalls({ lines }: { lines: ReorderShortfall[] }) {
  const t = useTranslations('orders.again');
  const locale = useLocale();
  return (
    <ul className="mt-2 list-disc space-y-1 pl-5 font-normal">
      {lines.map((line) => {
        const { text } = pickLocalized(
          { nameEn: line.productNameEn, nameBn: line.productNameBn },
          locale,
        );
        const name = `${text} (${line.variantNameEn})`;
        return (
          <li key={name}>
            {line.basketQuantity === 0
              ? t('none', { name })
              : t('fewer', {
                  name,
                  got: formatCount(line.basketQuantity, locale),
                  wanted: formatCount(line.orderedQuantity, locale),
                })}
          </li>
        );
      })}
    </ul>
  );
}

/** How it went: everything, part of it, or nothing of what the order held. */
const outcomeOf = (
  shortfalls: ReorderShortfall[],
  lineCount: number,
): 'done' | 'partly' | 'nothing' => {
  if (shortfalls.length === 0) {
    return 'done';
  }
  const missing = shortfalls.filter((line) => line.basketQuantity === 0);
  return missing.length === lineCount ? 'nothing' : 'partly';
};

function Outcome({ shortfalls, lineCount }: { shortfalls: ReorderShortfall[]; lineCount: number }) {
  const t = useTranslations('orders.again');
  const outcome = outcomeOf(shortfalls, lineCount);
  return (
    <div role="status" className="rounded-xl bg-warm px-4 py-3 text-sm font-medium text-ink">
      <p>{t(outcome)}</p>
      {outcome === 'partly' ? <Shortfalls lines={shortfalls} /> : null}
      {outcome === 'nothing' ? null : (
        <button
          type="button"
          onClick={openCart}
          className={`${BUTTON} mt-3 bg-brand text-white hover:bg-brand-light`}
        >
          {t('openCart')}
        </button>
      )}
    </div>
  );
}

/** Puts what this order held back in the cart, as far as stock allows, and says what it could not. */
export function OrderAgain({
  orderId,
  lineCount,
}: {
  orderId: string;
  /** How many different products the order held. */
  lineCount: number;
}) {
  const t = useTranslations('orders.again');
  const [state, action, pending] = useActionState(reorderAction, IDLE);

  return (
    <form action={action} className="mt-4 space-y-3 border-t border-border pt-4">
      <input type="hidden" name="orderId" value={orderId} />
      <button
        type="submit"
        disabled={pending}
        className={`${BUTTON} border border-brand bg-white text-brand hover:bg-brand hover:text-white disabled:opacity-70`}
      >
        <RotateCcw aria-hidden="true" size={16} />
        {pending ? t('pending') : t('action')}
      </button>
      {state.status === 'done' ? (
        <Outcome shortfalls={state.shortfalls} lineCount={lineCount} />
      ) : (
        <p className="text-xs text-subtle">{t('hint')}</p>
      )}
      {state.status === 'error' ? (
        <p
          key={state.at}
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {t(`errors.${state.error}`)}
        </p>
      ) : null}
    </form>
  );
}
