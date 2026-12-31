import { ChevronLeft, ChevronRight, PackageOpen } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { Link } from '../../i18n/navigation';
import { listProducts, type Paginated, type ProductListResult } from '../../lib/api/catalog';
import { getCart } from '../../lib/cart/getCart';
import { type CartLineView, linesBySlug } from '../../lib/cart/view';
import { FIRST_PAGE, listingHref, type ListingParams, toListingFilter } from '../../lib/listing';
import { ROUTES } from '../../lib/routes';
import { ProductCards } from '../product/ProductCards';

const BUTTON =
  'inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-white px-4 text-sm font-semibold text-ink transition hover:border-brand hover:text-brand active:scale-[0.98]';

interface ListProps {
  /** The list's address without its language. */
  path: string;
  list: ListingParams;
}

/** Previous and next, or nothing when everything fits on one page. */
function Pages({ path, list, meta }: ListProps & { meta: Paginated<unknown>['meta'] }) {
  const t = useTranslations('listing');
  if (meta.totalPages <= 1) {
    return null;
  }
  return (
    <nav
      aria-label={t('pagesLabel')}
      className="mt-10 flex flex-wrap items-center justify-center gap-3"
    >
      {list.page > 1 ? (
        <Link href={listingHref(path, { ...list, page: list.page - 1 })} className={BUTTON}>
          <ChevronLeft aria-hidden="true" size={16} />
          {t('previous')}
        </Link>
      ) : null}
      <span className="px-2 text-sm text-subtle">
        {t('pageOf', { page: meta.page, total: meta.totalPages })}
      </span>
      {meta.hasNextPage ? (
        <Link href={listingHref(path, { ...list, page: list.page + 1 })} className={BUTTON}>
          {t('next')}
          <ChevronRight aria-hidden="true" size={16} />
        </Link>
      ) : null}
    </nav>
  );
}

/** Why the list is empty, and the nearest way to one that is not. */
function EmptyList({ path, list, totalItems }: ListProps & { totalItems: number }) {
  const t = useTranslations('listing');
  const pastTheEnd = totalItems > 0;
  const message = (text: string, action?: ReactNode) => (
    <div className="rounded-2xl border border-border bg-white px-6 py-12 text-center">
      <PackageOpen aria-hidden="true" size={40} className="mx-auto text-subtle" />
      <p className="mt-3 text-ink">{text}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );

  if (pastTheEnd) {
    return message(
      t('pastTheEnd'),
      <Link href={listingHref(path, { ...list, page: 1 })} className={BUTTON}>
        {t('firstPage')}
      </Link>,
    );
  }
  if (list.freshOnly) {
    return message(
      t('emptyFresh'),
      <Link href={listingHref(path, { ...list, freshOnly: false, page: 1 })} className={BUTTON}>
        {t('showEverything')}
      </Link>,
    );
  }
  if (list.term !== undefined) {
    return message(
      t('emptySearch', { term: list.term }),
      <Link href={listingHref(ROUTES.products, FIRST_PAGE)} className={BUTTON}>
        {t('seeAll')}
      </Link>,
    );
  }
  if (path !== ROUTES.products) {
    return message(
      list.offersOnly ? t('emptyOffers') : t('emptyCategory'),
      <Link href={listingHref(ROUTES.products, FIRST_PAGE)} className={BUTTON}>
        {t('seeAll')}
      </Link>,
    );
  }
  return message(t('emptyShop'));
}

interface ListingResultViewProps extends ListProps {
  result: ProductListResult;
  cartLines: ReadonlyMap<string, CartLineView[]>;
}

/** One loaded page of a product list, or its empty or error state. */
export function ListingResultView({ path, list, result, cartLines }: ListingResultViewProps) {
  const t = useTranslations('listing');

  if (!result.ok) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-border bg-white px-6 py-12 text-center text-ink"
      >
        <p>{t('error')}</p>
        <Link href={listingHref(path, list)} className={`${BUTTON} mt-5`}>
          {t('retry')}
        </Link>
      </div>
    );
  }

  const { items, meta } = result.page;
  if (items.length === 0) {
    return <EmptyList path={path} list={list} totalItems={meta.totalItems} />;
  }

  const before = (meta.page - 1) * meta.limit;
  return (
    <>
      <p className="mb-4 text-sm text-subtle">
        {t('range', { from: before + 1, to: before + items.length, total: meta.totalItems })}
      </p>
      <ProductCards items={items} cartLines={cartLines} />
      <Pages path={path} list={list} meta={meta} />
    </>
  );
}

/** Loads one page of a list; suspends behind the card skeleton. */
export async function ListingResults({
  path,
  list,
  categorySlug,
}: ListProps & { categorySlug?: string | undefined }) {
  const [result, cart] = await Promise.all([
    listProducts(toListingFilter(list, categorySlug)),
    getCart(),
  ]);
  return (
    <ListingResultView path={path} list={list} result={result} cartLines={linesBySlug(cart)} />
  );
}
