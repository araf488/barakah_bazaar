import { formatPoysha } from '@barakah/ui';

import type { AdminProductDetail } from '../../../lib/admin/catalog/api';
import { VARIANT_COPY } from '../../../lib/admin/catalog/copy';
import { VariantForm } from './VariantForm';

const LOCALE = 'en';

/**
 * The sizes a product is sold in: each with its price and SKU, editable in place, and a form
 * for the next one. A variant cannot be removed here; the API has no route for it.
 */
export function VariantsPanel({ product }: { product: AdminProductDetail }) {
  return (
    <section
      aria-labelledby="variants-title"
      className="space-y-4 rounded-2xl border border-border bg-white p-5"
    >
      <div>
        <h2 id="variants-title" className="font-display text-xl font-semibold text-ink">
          {VARIANT_COPY.title}
        </h2>
        <p className="mt-1 text-sm text-subtle">{VARIANT_COPY.intro}</p>
      </div>
      {product.variants.length > 0 ? (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {product.variants.map((variant) => (
            <li key={variant.id}>
              <details className="group">
                <summary
                  aria-label={VARIANT_COPY.editNamed.replace('{name}', variant.nameEn)}
                  className="grid min-h-11 cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-ink">
                      {variant.nameEn}
                      {variant.isDefault ? (
                        <span className="ml-2 rounded-full bg-warm px-2 py-0.5 text-xs font-semibold text-ink">
                          {VARIANT_COPY.default}
                        </span>
                      ) : null}
                      {variant.isActive ? null : (
                        <span className="ml-2 rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800">
                          {VARIANT_COPY.inactive}
                        </span>
                      )}
                    </span>
                    <span dir="ltr" className="block truncate font-mono text-xs text-subtle">
                      {variant.sku} · {variant.unitLabel}
                    </span>
                  </span>
                  <span className="text-right text-sm">
                    <span className="block font-semibold text-ink">
                      {formatPoysha(variant.pricePoysha, LOCALE)}
                    </span>
                    {variant.compareAtPricePoysha ? (
                      <span className="block text-xs text-subtle line-through">
                        {formatPoysha(variant.compareAtPricePoysha, LOCALE)}
                      </span>
                    ) : null}
                    <span className="block text-xs font-semibold text-brand group-open:hidden">
                      {VARIANT_COPY.edit}
                    </span>
                  </span>
                </summary>
                <div className="border-t border-border px-4 py-4">
                  <VariantForm
                    productId={product.id}
                    pricingMode={product.pricingMode}
                    variant={variant}
                  />
                </div>
              </details>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-subtle">{VARIANT_COPY.none}</p>
      )}
      <div className="border-t border-border pt-4">
        <h3 className="mb-3 font-semibold text-ink">{VARIANT_COPY.add}</h3>
        <VariantForm productId={product.id} pricingMode={product.pricingMode} />
      </div>
    </section>
  );
}
