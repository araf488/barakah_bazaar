'use client';

import { Heart } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';

import { setSavedAction } from '../../lib/wishlist/actions';
import { SAVE_FIELD, SAVE_ON } from '../../lib/wishlist/fields';

/** Keeps a product for later, or lets it go again. On a phone the heart stands on its own. */
export function SaveButton({ slug, name, saved }: { slug: string; name: string; saved: boolean }) {
  const t = useTranslations('wishlist');
  const [state, action, pending] = useActionState(setSavedAction, { saved });
  const word = state.saved ? t('saved') : t('save');

  return (
    <form action={action} className="relative">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name={SAVE_FIELD} value={state.saved ? '' : SAVE_ON} />
      <button
        type="submit"
        disabled={pending}
        aria-label={`${word} ${t('saveLabel', { name })}`}
        className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full border border-border bg-white text-sm font-semibold text-ink transition hover:border-brand hover:text-brand active:scale-95 disabled:opacity-70 sm:px-4"
      >
        <Heart
          aria-hidden="true"
          size={16}
          className={state.saved ? 'fill-brand text-brand' : undefined}
        />
        <span className="max-sm:hidden">{pending ? t('saving') : word}</span>
      </button>
      {state.error ? (
        <p
          role="alert"
          className="absolute top-full right-0 z-10 mt-2 w-56 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          {t(`errors.${state.error}`)}
        </p>
      ) : null}
    </form>
  );
}
