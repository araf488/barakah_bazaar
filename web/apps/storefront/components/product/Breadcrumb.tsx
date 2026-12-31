import { LocalizedName } from '@barakah/ui';
import { ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { Link } from '../../i18n/navigation';
import type { CategoryNode, ProductDetail } from '../../lib/api/catalog';
import { categoryPath, ROUTES } from '../../lib/routes';

const CRUMB_LINK =
  'inline-flex min-h-11 min-w-11 items-center justify-center font-medium underline-offset-4 transition-colors hover:text-brand hover:underline';

export interface Crumb {
  key: string;
  href: string;
  label: ReactNode;
}

function CategoryName({ category }: { category: CategoryNode }) {
  return <LocalizedName entity={category} locale={useLocale()} />;
}

/** A category as one step of a trail, linking to its page. */
export const categoryCrumb = (category: CategoryNode): Crumb => ({
  key: category.id,
  href: categoryPath(category.slug),
  label: <CategoryName category={category} />,
});

/** Home, the pages above this one, then this page, which is not a link. */
export function Crumbs({ links, current }: { links: Crumb[]; current: ReactNode }) {
  const t = useTranslations();
  const trail: Crumb[] = [{ key: 'home', href: ROUTES.home, label: t('header.home') }, ...links];

  return (
    <nav aria-label={t('pdp.breadcrumb')}>
      <ol className="flex flex-wrap items-center gap-x-2 text-sm text-subtle">
        {trail.map(({ key, href, label }) => (
          <li key={key} className="flex items-center gap-2">
            <Link href={href} className={CRUMB_LINK}>
              {label}
            </Link>
            <ChevronRight aria-hidden="true" size={14} className="shrink-0" />
          </li>
        ))}
        <li aria-current="page" className="line-clamp-1 font-medium text-ink">
          {current}
        </li>
      </ol>
    </nav>
  );
}

/**
 * Home, the product's category, the product. The category is left out when it is not in the tree
 * (e.g. inactive), because its page would be a 404.
 */
export function Breadcrumb({
  category,
  product,
}: {
  category: CategoryNode | undefined;
  product: Pick<ProductDetail, 'nameEn' | 'nameBn'>;
}) {
  const locale = useLocale();

  return (
    <Crumbs
      links={category ? [categoryCrumb(category)] : []}
      current={<LocalizedName entity={product} locale={locale} />}
    />
  );
}
