import { LocalizedName } from '@barakah/ui';
import { useLocale, useTranslations } from 'next-intl';

import type { CategoryNode } from '../../lib/api/catalog';
import { categoryPath, LIVE_PAGES, ROUTES } from '../../lib/routes';
import { NavLink } from './NavLink';

/**
 * The header's second row: Home, all products, offers, the admin's top-level categories, then the
 * perishables listing. Left out on phones, where the bottom bar opens the same lists and a
 * second sticky row would take room from the products. Figma's "Flash Deals", "Account" and "Admin Portal" entries are gone: the API has no
 * flash deals, the account lives in the header's top row, and staff sign in at /admin.
 *
 * Product list and Fresh links appear only once those pages exist (`LIVE_PAGES`); a row holding
 * nothing but Home is not rendered at all.
 */
export function CategoryNav({ categories }: { categories: CategoryNode[] }) {
  const t = useTranslations('header');
  const locale = useLocale();
  const shownCategories = LIVE_PAGES.category ? categories : [];

  if (!LIVE_PAGES.category && !LIVE_PAGES.fresh) {
    return null;
  }

  return (
    <nav aria-label={t('categoryNav')} className="hidden border-t border-border md:block">
      <ul className="scroll-row flex gap-1 py-1">
        <li>
          <NavLink href={ROUTES.home}>{t('home')}</NavLink>
        </li>
        {LIVE_PAGES.category ? (
          <li>
            <NavLink href={ROUTES.products}>{t('allProducts')}</NavLink>
          </li>
        ) : null}
        {LIVE_PAGES.offers ? (
          <li>
            <NavLink href={ROUTES.offers}>{t('offers')}</NavLink>
          </li>
        ) : null}
        {shownCategories.map((category) => (
          <li key={category.id}>
            <NavLink href={categoryPath(category.slug)}>
              <LocalizedName entity={category} locale={locale} />
            </NavLink>
          </li>
        ))}
        {LIVE_PAGES.fresh ? (
          <li>
            <NavLink href={ROUTES.fresh}>{t('freshDaily')}</NavLink>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}
