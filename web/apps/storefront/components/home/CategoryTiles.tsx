import { LocalizedName, pickLocalized } from '@barakah/ui';
import { useLocale, useTranslations } from 'next-intl';

import { Link } from '../../i18n/navigation';
import type { CategoryNode } from '../../lib/api/catalog';
import { categoryPath } from '../../lib/routes';

/** Rendered size of a tile image, for the browser to reserve space. */
const TILE_IMAGE_SIZE = 200;

/**
 * A category without an image shows its first letter in the display face on the warm tile,
 * a placeholder that reads as one rather than a stock photo standing in for the category.
 */
function TileImage({ category }: { category: CategoryNode }) {
  const locale = useLocale();
  if (category.imageUrl) {
    return (
      <img
        src={category.imageUrl}
        alt=""
        width={TILE_IMAGE_SIZE}
        height={TILE_IMAGE_SIZE}
        loading="lazy"
        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex h-full w-full items-center justify-center font-display text-3xl text-brand/40 sm:text-4xl"
    >
      {Array.from(pickLocalized(category, locale).text)[0]}
    </span>
  );
}

/**
 * The admin's top-level categories, each opening its own page, in one row: products follow
 * right below, and more categories than fit are a swipe away.
 */
export function CategoryTiles({ categories }: { categories: CategoryNode[] }) {
  const t = useTranslations('home.categories');
  const locale = useLocale();

  if (categories.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="categories-title"
      className="mx-auto max-w-7xl px-4 pt-6 pb-2 sm:px-6 sm:pt-8 lg:px-8"
    >
      <h2
        id="categories-title"
        className="mb-4 font-display text-2xl leading-tight text-ink sm:mb-6 sm:text-3xl"
      >
        {t('title')}
      </h2>
      <ul className="scroll-row -mx-4 flex gap-2 px-4 pt-1 pb-2 sm:mx-0 sm:gap-3 sm:px-0">
        {categories.map((category) => (
          <li
            key={category.id}
            className="w-20 shrink-0 sm:w-28 lg:w-auto lg:max-w-32 lg:min-w-24 lg:shrink lg:grow lg:basis-24"
          >
            <Link
              href={categoryPath(category.slug)}
              className="group flex h-full flex-col items-center gap-2 rounded-2xl p-1.5 transition duration-300 active:scale-95 sm:border sm:border-border sm:bg-white sm:p-3 sm:hover:-translate-y-1 sm:hover:border-brand sm:hover:shadow-lg"
            >
              <span className="block aspect-square w-full overflow-hidden rounded-2xl bg-warm sm:rounded-xl">
                <TileImage category={category} />
              </span>
              <span className="line-clamp-2 text-center text-xs leading-tight font-semibold text-ink">
                <LocalizedName entity={category} locale={locale} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
