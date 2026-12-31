import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import type { StorefrontLocale } from '../../i18n/messages';
import type { CategoryNode } from '../../lib/api/catalog';
import type { ListingParams } from '../../lib/listing';
import { categoryPath, ROUTES } from '../../lib/routes';
import { localizedPath } from '../../lib/seo/alternates';
import { CategoryChips } from './CategoryChips';
import { ListingControls } from './ListingControls';
import { ListingResults } from './ListingResults';

interface ListingViewProps {
  title: ReactNode;
  breadcrumb: ReactNode;
  /** The top-level categories, offered as chips on phones, where the header has no room. */
  categories: CategoryNode[];
  /** The category whose products are listed; every product when left out. */
  category?: CategoryNode;
  list: ListingParams;
  /** Shown under the title, e.g. the search field. */
  children?: ReactNode;
}

const pathOf = ({ category, list }: Pick<ListingViewProps, 'category' | 'list'>): string => {
  if (category) {
    return categoryPath(category.slug);
  }
  if (list.offersOnly) {
    return ROUTES.offers;
  }
  return list.term === undefined ? ROUTES.products : ROUTES.search;
};

/**
 * A product list page: where the shopper is, what is beneath it, order and filter, then the
 * products. Shared by "All products" and each category so both behave alike. The products are not
 * streamed in behind placeholders: they are what the page is for, and a streamed part never
 * appears without JavaScript.
 */
export function ListingView(props: ListingViewProps) {
  const { title, breadcrumb, categories, category, list, children } = props;
  const t = useTranslations('listing');
  const locale = useLocale() as StorefrontLocale;
  const path = pathOf(props);

  return (
    <div className="mx-auto max-w-7xl px-4 pt-4 pb-16 sm:px-6 lg:px-8">
      {breadcrumb}
      <h1 className="mt-2 mb-5 font-display text-3xl leading-tight font-semibold break-words text-ink sm:text-4xl">
        {title}
      </h1>
      {children}
      <CategoryChips
        label={t('categories')}
        allLabel={t('allShort')}
        offersLabel={t('offersShort')}
        categories={categories}
        current={path}
        className="mb-3 md:hidden"
      />
      {category ? (
        <CategoryChips
          label={t('subcategories')}
          categories={category.children}
          current={path}
          className="mb-3"
        />
      ) : null}
      <div className="mb-6">
        <ListingControls path={path} action={localizedPath(locale, path)} list={list} />
      </div>
      <section aria-labelledby="listing-results">
        <h2 id="listing-results" className="sr-only">
          {t('results')}
        </h2>
        <ListingResults path={path} list={list} categorySlug={category?.slug} />
      </section>
    </div>
  );
}
