'use client';

import { useTranslations } from 'next-intl';
import { useOptimistic, useTransition } from 'react';

import { useRouter } from '../../i18n/navigation';
import {
  FRESH_ON,
  FRESH_PARAM,
  listingHref,
  type ListingParams,
  SORT_PARAM,
  sortsOf,
  TERM_PARAM,
} from '../../lib/listing';

const CONTROL =
  'min-h-11 rounded-xl border border-border bg-white text-sm font-medium text-ink transition-colors hover:border-brand';

/**
 * Order and the fresh-only switch. Each change goes to its own address, back on the first page,
 * so a list can be shared and the Back button undoes a choice. The control shows the new choice
 * at once while the list loads. Without JavaScript it is a plain form with a button.
 */
export function ListingControls({
  path,
  action,
  list,
}: {
  /** The list's address without its language. */
  path: string;
  /** The same address with its language, where the form goes without JavaScript. */
  action: string;
  list: ListingParams;
}) {
  const t = useTranslations('listing');
  const router = useRouter();
  const sorts = sortsOf(list);
  const [pending, startTransition] = useTransition();
  const [shown, show] = useOptimistic(list);

  const change = (choice: Partial<ListingParams>) =>
    startTransition(() => {
      const next = { ...shown, ...choice, page: 1 };
      show(next);
      router.push(listingHref(path, next), { scroll: false });
    });

  return (
    <form
      action={action}
      method="get"
      aria-label={t('controls')}
      aria-busy={pending}
      className="flex flex-wrap items-center gap-3 transition-opacity aria-busy:opacity-60"
    >
      {list.term === undefined ? null : <input type="hidden" name={TERM_PARAM} value={list.term} />}
      <label className={`${CONTROL} inline-flex cursor-pointer items-center gap-2 px-4`}>
        <input
          type="checkbox"
          name={FRESH_PARAM}
          value={FRESH_ON}
          checked={shown.freshOnly}
          onChange={(event) => change({ freshOnly: event.target.checked })}
          className="size-4 accent-brand"
        />
        {t('freshOnly')}
      </label>
      <label className="inline-flex items-center gap-2 text-sm text-subtle">
        {t('sort')}
        <select
          name={SORT_PARAM}
          value={shown.sort}
          onChange={(event) => {
            const sort = sorts.find((option) => option === event.target.value);
            if (sort) {
              change({ sort });
            }
          }}
          className={`${CONTROL} px-3`}
        >
          {sorts.map((sort) => (
            <option key={sort} value={sort}>
              {t(`sorts.${sort}`)}
            </option>
          ))}
        </select>
      </label>
      <noscript>
        <button type="submit" className={`${CONTROL} px-4`}>
          {t('apply')}
        </button>
      </noscript>
    </form>
  );
}
