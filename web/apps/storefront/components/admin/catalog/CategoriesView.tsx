import type { AdminCategory } from '../../../lib/admin/catalog/api';
import { CATEGORY_COPY } from '../../../lib/admin/catalog/copy';
import type { Loaded } from '../../../lib/admin/orders/api';
import { countLabel } from '../../../lib/admin/plural';
import { CatalogTabs } from './CatalogTabs';
import { CategoryForm, DeactivateCategory } from './CategoryForm';
import { CategoryPicture } from './CategoryPicture';

interface Placed {
  category: AdminCategory;
  depth: number;
}

/**
 * Categories as a tree, each under its parent. One whose parent is missing goes at the top, and
 * any caught in a loop of parents is listed at the end rather than left out.
 */
export const treeOrder = (categories: readonly AdminCategory[]): Placed[] => {
  const ids = new Set(categories.map((category) => category.id));
  const children = new Map<string | null, AdminCategory[]>();
  for (const category of categories) {
    const parent = category.parentId && ids.has(category.parentId) ? category.parentId : null;
    children.set(parent, [...(children.get(parent) ?? []), category]);
  }
  const placed: Placed[] = [];
  const seen = new Set<string>();
  const walk = (parent: string | null, depth: number) => {
    for (const category of children.get(parent) ?? []) {
      if (!seen.has(category.id)) {
        seen.add(category.id);
        placed.push({ category, depth });
        walk(category.id, depth + 1);
      }
    }
  };
  walk(null, 0);
  // A parent chain that loops never reaches the top; list those too rather than lose them.
  const stranded = categories.filter((category) => !seen.has(category.id));
  return [...placed, ...stranded.map((category) => ({ category, depth: 0 }))];
};

/** Indent per level, capped so a deep tree still fits a phone. */
const INDENT = ['', 'pl-4', 'pl-8', 'pl-12'] as const;

function CategoryRow({ category, depth, categories }: Placed & { categories: AdminCategory[] }) {
  return (
    <li className={INDENT[Math.min(depth, INDENT.length - 1)]}>
      <details className="group rounded-xl border border-border bg-white">
        <summary
          aria-label={CATEGORY_COPY.editNamed.replace('{name}', category.nameEn)}
          className="grid min-h-11 cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden"
        >
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-ink">
              {category.nameEn}
              {category.isActive ? null : (
                <span className="ml-2 rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800">
                  {CATEGORY_COPY.inactive}
                </span>
              )}
            </span>
            <span lang="bn" className="block truncate text-xs text-subtle">
              {category.nameBn}
            </span>
          </span>
          <span className="text-right text-xs text-subtle">
            <span className="block">
              {countLabel(CATEGORY_COPY.products, category.productCount)}
            </span>
            <span className="block font-semibold text-brand group-open:hidden">
              {CATEGORY_COPY.edit}
            </span>
          </span>
        </summary>
        <div className="space-y-4 border-t border-border px-4 py-4">
          <CategoryForm category={category} categories={categories} />
          <CategoryPicture category={category} />
          {category.isActive ? (
            <div className="border-t border-border pt-4">
              <DeactivateCategory category={category} />
            </div>
          ) : null}
        </div>
      </details>
    </li>
  );
}

/** The catalog's categories, nested under their parents, each editable in place, and a new one. */
export function CategoriesView({ result }: { result: Loaded<AdminCategory[]> }) {
  const categories = result.ok ? result.data : [];
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <h1 className="font-display text-3xl font-semibold text-ink">{CATEGORY_COPY.title}</h1>
        <p className="mt-1 text-sm text-subtle">{CATEGORY_COPY.intro}</p>
      </div>
      <CatalogTabs current="categories" />
      {result.ok ? (
        <ul className="space-y-1.5">
          {treeOrder(categories).map(({ category, depth }) => (
            <CategoryRow
              key={category.id}
              category={category}
              depth={depth}
              categories={categories}
            />
          ))}
        </ul>
      ) : (
        <p
          role="alert"
          className="rounded-2xl border border-border bg-white px-6 py-10 text-center text-sm text-ink"
        >
          {CATEGORY_COPY.loadError}
        </p>
      )}
      {result.ok && categories.length === 0 ? (
        <p className="text-sm text-subtle">{CATEGORY_COPY.none}</p>
      ) : null}
      <section
        aria-labelledby="new-category-title"
        className="space-y-4 rounded-2xl border border-border bg-white p-5"
      >
        <h2 id="new-category-title" className="font-display text-xl font-semibold text-ink">
          {CATEGORY_COPY.add}
        </h2>
        <p className="text-sm text-subtle">{CATEGORY_COPY.pictureLater}</p>
        <CategoryForm categories={categories} />
      </section>
    </div>
  );
}
