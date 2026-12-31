'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';

import { setSavedAction } from '../../lib/wishlist/actions';

/** Takes one product off the saved list; the page then redraws without it. */
export function RemoveSaved({ slug, name }: { slug: string; name: string }) {
  const t = useTranslations('wishlist');
  const [state, action, pending] = useActionState(setSavedAction, { saved: true });

  return (
    <form action={action} className="mt-1 text-center">
      <input type="hidden" name="slug" value={slug} />
      <button
        type="submit"
        disabled={pending}
        aria-label={`${t('remove')} ${t('removeLabel', { name })}`}
        className="inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-medium text-subtle underline-offset-4 transition hover:text-brand hover:underline disabled:opacity-70"
      >
        {pending ? t('removing') : t('remove')}
      </button>
      {state.error ? (
        <p role="alert" className="text-sm text-red-800">
          {t(`errors.${state.error}`)}
        </p>
      ) : null}
    </form>
  );
}
