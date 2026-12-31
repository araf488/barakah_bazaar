import { Category } from '../../infra/prisma/prisma-client';

type CategoryLink = Pick<Category, 'id' | 'slug' | 'parentId'>;

/**
 * The category with this slug and everything beneath it, however deep. A shopper who opens
 * "Dairy" expects the doi filed under "Dairy > Doi". Empty when no category given has the slug,
 * which is also the answer for a switched-off one when only active rows are passed in.
 */
export const categoryFamilyIds = (categories: readonly CategoryLink[], slug: string): string[] => {
  const root = categories.find((category) => category.slug === slug);
  // The set both collects the answer and stops a parent loop from running forever. Adding while
  // iterating is defined for a Set: what is added is visited too.
  const family = new Set<string>(root ? [root.id] : []);
  for (const parentId of family) {
    categories
      .filter((category) => category.parentId === parentId)
      .forEach((child) => family.add(child.id));
  }
  return [...family];
};

/**
 * Rows in the order of `ids`. `WHERE id IN (...)` answers in whatever order Postgres finds
 * convenient, so a list ordered elsewhere is put back in order here. An id without a row (a
 * product unpublished between the two reads) is dropped rather than left as a hole.
 */
export const inIdOrder = <TRow extends { id: string }>(
  ids: readonly string[],
  rows: readonly TRow[],
): TRow[] => {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.map((id) => byId.get(id)).filter((row): row is TRow => row !== undefined);
};
