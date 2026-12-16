import type { Metadata } from 'next';

import { ProductsView } from '../../../../components/admin/catalog/ProductsView';
import { listStaffCategories, listStaffProducts } from '../../../../lib/admin/catalog/api';
import { CATALOG_COPY } from '../../../../lib/admin/catalog/copy';
import { parseProductQuery, productsHref } from '../../../../lib/admin/catalog/query';
import { CATALOG_ROLES } from '../../../../lib/admin/roles';
import { requireStaff } from '../../../../lib/admin/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: CATALOG_COPY.title };

interface Props {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

/** Every product, whatever its status, for the roles that run the catalog. */
export default async function AdminCatalogPage({ searchParams }: Props) {
  const query = parseProductQuery(await searchParams);
  await requireStaff(productsHref(query), CATALOG_ROLES);
  const [result, categories] = await Promise.all([listStaffProducts(query), listStaffCategories()]);
  return (
    <ProductsView query={query} result={result} categories={categories.ok ? categories.data : []} />
  );
}
