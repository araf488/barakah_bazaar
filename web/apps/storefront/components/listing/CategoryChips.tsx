import { LocalizedName } from '@barakah/ui';
import { useLocale } from 'next-intl';

import { Link } from '../../i18n/navigation';
import type { CategoryNode } from '../../lib/api/catalog';
import { categoryPath, ROUTES } from '../../lib/routes';

const CHIP =
  'inline-flex min-h-11 items-center whitespace-nowrap rounded-full border border-border bg-white px-4 text-sm font-semibold text-subtle transition hover:border-brand hover:text-brand active:scale-95 aria-[current=page]:border-brand aria-[current=page]:bg-brand aria-[current=page]:text-white';

/** Links from one product list to others, in a row that scrolls sideways when it must. */
export function CategoryChips({
  label,
  categories,
  allLabel,
  offersLabel,
  current,
  className = '',
}: {
  label: string;
  categories: CategoryNode[];
  /** Names a first chip for the list of all products; left out when not given. */
  allLabel?: string;
  /** Names a chip for the reduced products; left out when not given. */
  offersLabel?: string;
  /** The address of the list being shown, without its language. */
  current: string;
  className?: string;
}) {
  const locale = useLocale();
  if (categories.length === 0) {
    return null;
  }
  const wholeShop = [
    [ROUTES.products, allLabel],
    [ROUTES.offers, offersLabel],
  ].flatMap(([path, name]) => (path && name ? [[path, name] as const] : []));
  const currentOf = (path: string) => (path === current ? 'page' : undefined);

  return (
    <nav aria-label={label} className={className}>
      <ul className="scroll-row flex gap-2 pb-2">
        {wholeShop.map(([path, name]) => (
          <li key={path}>
            <Link href={path} aria-current={currentOf(path)} className={CHIP}>
              {name}
            </Link>
          </li>
        ))}
        {categories.map((category) => {
          const path = categoryPath(category.slug);
          return (
            <li key={category.id}>
              <Link href={path} aria-current={currentOf(path)} className={CHIP}>
                <LocalizedName entity={category} locale={locale} />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
