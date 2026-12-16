import type { Metadata } from 'next';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';

import { ProductForm } from '../../../../../components/admin/catalog/ProductForm';
import { listStaffCategories } from '../../../../../lib/admin/catalog/api';
import { PRODUCT_COPY } from '../../../../../lib/admin/catalog/copy';
import { CATALOG_PATHS } from '../../../../../lib/admin/catalog/query';
import { CATALOG_ROLES } from '../../../../../lib/admin/roles';
import { requireStaff } from '../../../../../lib/admin/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: PRODUCT_COPY.newTitle };

/** A new product starts as a draft; its page opens once it exists, for variants and pictures. */
export default async function NewProductPage() {
  await requireStaff(CATALOG_PATHS.newProduct, CATALOG_ROLES);
  const categories = await listStaffCategories();
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <Link
          href={CATALOG_PATHS.products}
          className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-subtle underline-offset-4 hover:text-brand hover:underline"
        >
          <ChevronLeft aria-hidden="true" size={16} />
          {PRODUCT_COPY.back}
        </Link>
        <h1 className="mt-2 font-display text-3xl font-semibold text-ink">
          {PRODUCT_COPY.newTitle}
        </h1>
        <p className="mt-1 text-sm text-subtle">{PRODUCT_COPY.newIntro}</p>
      </div>
      <section className="rounded-2xl border border-border bg-white p-5">
        <ProductForm categories={categories.ok ? categories.data : []} />
      </section>
    </div>
  );
}
