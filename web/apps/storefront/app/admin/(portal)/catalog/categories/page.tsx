import type { Metadata } from 'next';

import { CategoriesView } from '../../../../../components/admin/catalog/CategoriesView';
import { listStaffCategories } from '../../../../../lib/admin/catalog/api';
import { CATEGORY_COPY } from '../../../../../lib/admin/catalog/copy';
import { CATALOG_PATHS } from '../../../../../lib/admin/catalog/query';
import { CATALOG_ROLES } from '../../../../../lib/admin/roles';
import { requireStaff } from '../../../../../lib/admin/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: CATEGORY_COPY.title };

export default async function AdminCategoriesPage() {
  await requireStaff(CATALOG_PATHS.categories, CATALOG_ROLES);
  return <CategoriesView result={await listStaffCategories()} />;
}
