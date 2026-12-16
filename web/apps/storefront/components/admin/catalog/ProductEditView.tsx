import { ChevronLeft, ExternalLink } from 'lucide-react';
import Link from 'next/link';

import type { AdminCategory, AdminProductDetail } from '../../../lib/admin/catalog/api';
import { PRODUCT_COPY } from '../../../lib/admin/catalog/copy';
import { CATALOG_PATHS } from '../../../lib/admin/catalog/query';
import { shopProductPath } from '../../../lib/admin/routes';
import { formatOrderMoment } from '../../../lib/orders/format';
import { ImagesPanel } from './ImagesPanel';
import { ListingStatusPill } from './ListingStatusPill';
import { ProductForm } from './ProductForm';
import { PublishControl } from './PublishControl';
import { VariantsPanel } from './VariantsPanel';

const LOCALE = 'en';

/**
 * One product for staff: whether it is on sale and the switch for it, its details, its variants
 * and its pictures. Live products link to their page in the shop.
 */
export function ProductEditView({
  product,
  categories,
}: {
  product: AdminProductDetail;
  categories: AdminCategory[];
}) {
  const activeVariants = product.variants.filter((variant) => variant.isActive).length;
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="space-y-3">
        <Link
          href={CATALOG_PATHS.products}
          className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-subtle underline-offset-4 hover:text-brand hover:underline"
        >
          <ChevronLeft aria-hidden="true" size={16} />
          {PRODUCT_COPY.back}
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-3xl font-semibold break-words text-ink">
                {product.nameEn}
              </h1>
              <ListingStatusPill status={product.status} />
            </div>
            <p lang="bn" className="mt-1 text-subtle">
              {product.nameBn}
            </p>
            <p className="mt-1 text-xs text-subtle">
              {PRODUCT_COPY.updated.replace('{date}', formatOrderMoment(product.updatedAt, LOCALE))}
            </p>
            {product.status === 'PUBLISHED' ? (
              <a
                href={shopProductPath(product.slug)}
                target="_blank"
                rel="noopener"
                className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand underline-offset-4 hover:underline"
              >
                {PRODUCT_COPY.viewInShop}
                <ExternalLink aria-hidden="true" size={14} />
              </a>
            ) : null}
          </div>
          <PublishControl
            productId={product.id}
            status={product.status}
            activeVariants={activeVariants}
          />
        </div>
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <section
          aria-labelledby="details-title"
          className="space-y-4 rounded-2xl border border-border bg-white p-5"
        >
          <h2 id="details-title" className="font-display text-xl font-semibold text-ink">
            {PRODUCT_COPY.details}
          </h2>
          <ProductForm product={product} categories={categories} />
        </section>
        <div className="space-y-6">
          <VariantsPanel product={product} />
          <ImagesPanel productId={product.id} images={product.images} />
        </div>
      </div>
    </div>
  );
}
