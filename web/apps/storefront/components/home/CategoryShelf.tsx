import { LocalizedName, pickLocalized } from '@barakah/ui';
import { useLocale } from 'next-intl';

import type { CartLineView } from '../../lib/cart/view';
import type { Shelf } from '../../lib/homeShelves';
import { categoryPath } from '../../lib/routes';
import { SectionHeading } from './SectionHeading';
import { ShelfRow } from './ShelfRow';

interface CategoryShelfProps {
  shelf: Shelf;
  /** Cart lines by product slug, so each card shows its quick-add state. */
  cartLines: ReadonlyMap<string, CartLineView[]>;
}

/** The newest products of one category. */
export function CategoryShelf({ shelf: { category, items }, cartLines }: CategoryShelfProps) {
  const locale = useLocale();
  const titleId = `shelf-${category.id}`;

  return (
    <section
      aria-labelledby={titleId}
      className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8"
    >
      <SectionHeading
        id={titleId}
        href={categoryPath(category.slug)}
        listName={pickLocalized(category, locale).text}
      >
        <LocalizedName entity={category} locale={locale} />
      </SectionHeading>
      <ShelfRow items={items} cartLines={cartLines} />
    </section>
  );
}
