import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { ProductEditView } from '../../../../../components/admin/catalog/ProductEditView';
import { getStaffProduct, listStaffCategories } from '../../../../../lib/admin/catalog/api';
import { PRODUCT_COPY } from '../../../../../lib/admin/catalog/copy';
import { productPath } from '../../../../../lib/admin/catalog/query';
import { CATALOG_ROLES } from '../../../../../lib/admin/roles';
import { requireStaff } from '../../../../../lib/admin/session';

export const dynamic = 'force-dynamic';

const STATUS_NOT_FOUND = 404;
const STATUS_BAD_REQUEST = 400;

interface Props {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const result = await getStaffProduct((await params).id);
  return result.ok ? { title: result.data.nameEn } : {};
}

/** One product to edit. An unknown or malformed id is the portal's 404. */
export default async function AdminProductPage({ params }: Props) {
  const { id } = await params;
  await requireStaff(productPath(id), CATALOG_ROLES);
  const [product, categories] = await Promise.all([getStaffProduct(id), listStaffCategories()]);
  if (
    !product.ok &&
    (product.status === STATUS_NOT_FOUND || product.status === STATUS_BAD_REQUEST)
  ) {
    notFound();
  }
  if (!product.ok) {
    return (
      <p role="alert" className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-ink">
        {PRODUCT_COPY.loadError}
      </p>
    );
  }
  return (
    <ProductEditView product={product.data} categories={categories.ok ? categories.data : []} />
  );
}
