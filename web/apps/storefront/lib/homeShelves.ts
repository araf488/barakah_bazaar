import { type CategoryNode, listProducts, type ProductListItem } from './api/catalog';

/** How many new products the home page opens with: whole rows of two and of four. */
export const NEW_ARRIVALS_LIMIT = 8;

/** One row on a wide screen; phones scroll through the same ones sideways. */
export const SHELF_LIMIT = 5;

/** Categories past these are one tap away in the category row at the top of the page. */
export const MOST_SHELVES = 6;

/** The newest products of one category. */
export interface Shelf {
  category: CategoryNode;
  items: ProductListItem[];
}

/**
 * A shelf for each of the first categories, in the admin's order. A category with nothing in it,
 * or whose products could not be read, is left out: the page has other shelves to show.
 */
export const loadShelves = async (categories: CategoryNode[]): Promise<Shelf[]> => {
  const shelves = await Promise.all(
    categories.slice(0, MOST_SHELVES).map(async (category) => {
      const result = await listProducts({ categorySlug: category.slug, limit: SHELF_LIMIT });
      return { category, items: result.ok ? result.page.items : [] };
    }),
  );
  return shelves.filter(({ items }) => items.length > 0);
};
