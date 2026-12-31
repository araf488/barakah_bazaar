import { Search } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { ListingView } from '../../../components/listing/ListingView';
import { Crumbs } from '../../../components/product/Breadcrumb';
import type { StorefrontLocale } from '../../../i18n/messages';
import { redirect } from '../../../i18n/navigation';
import { MAX_TERM_LENGTH, parseSearch, type SearchParams, TERM_PARAM } from '../../../lib/listing';
import { ROUTES } from '../../../lib/routes';
import { localizedPath } from '../../../lib/seo/alternates';

/** What is searched for comes from the address, so the page renders per request. */
export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}

/** Kept out of search engines: anyone can make up an address here, one per word. */
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const locale = (await params).locale as StorefrontLocale;
  const [t, search] = await Promise.all([getTranslations({ locale }), searchParams]);
  const list = parseSearch(search);
  const name = list
    ? t('listing.searchTitle', { term: list.term ?? '' })
    : t('listing.searchShort');
  return {
    title: `${name} · ${t('pdp.titleSuffix')}`,
    robots: { index: false, follow: true },
  };
}

/** Every product a search found. An address with nothing to search for opens all products. */
export default async function SearchPage({ params, searchParams }: Props) {
  const locale = (await params).locale as StorefrontLocale;
  setRequestLocale(locale);
  const [list, t] = await Promise.all([
    searchParams.then(parseSearch),
    getTranslations({ locale, namespace: 'listing' }),
  ]);
  if (!list) {
    redirect({ href: ROUTES.products, locale });
    return null;
  }

  return (
    <ListingView
      title={t('searchTitle', { term: list.term ?? '' })}
      breadcrumb={<Crumbs links={[]} current={t('searchShort')} />}
      categories={[]}
      list={list}
    >
      <form
        role="search"
        method="get"
        action={localizedPath(locale, ROUTES.search)}
        className="mb-4 flex max-w-xl gap-2"
      >
        <input
          key={list.term}
          type="search"
          name={TERM_PARAM}
          defaultValue={list.term}
          maxLength={MAX_TERM_LENGTH}
          enterKeyHint="search"
          aria-label={t('searchField')}
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-border bg-white px-4 text-base text-ink"
        />
        <button
          type="submit"
          aria-label={t('searchAction')}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand text-white transition hover:bg-brand-light active:scale-95"
        >
          <Search aria-hidden="true" size={18} />
        </button>
      </form>
    </ListingView>
  );
}
