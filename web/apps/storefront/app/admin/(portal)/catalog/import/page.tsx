import type { Metadata } from 'next';

import { CatalogTabs } from '../../../../../components/admin/catalog/CatalogTabs';
import { ImportForm } from '../../../../../components/admin/catalog/ImportForm';
import { IMPORT_COPY } from '../../../../../lib/admin/catalog/copy';
import { CATALOG_PATHS } from '../../../../../lib/admin/catalog/query';
import { CATALOG_ROLES } from '../../../../../lib/admin/roles';
import { requireStaff } from '../../../../../lib/admin/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: IMPORT_COPY.title };

export default async function AdminImportPage() {
  await requireStaff(CATALOG_PATHS.import, CATALOG_ROLES);
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <h1 className="font-display text-3xl font-semibold text-ink">{IMPORT_COPY.title}</h1>
        <p className="mt-1 text-sm text-subtle">{IMPORT_COPY.intro}</p>
      </div>
      <CatalogTabs current="import" />
      <section className="rounded-2xl border border-border bg-white p-5">
        <ImportForm />
      </section>
    </div>
  );
}
