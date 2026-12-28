'use client';

import { useFormStatus } from 'react-dom';

import { ACTIVITY_COPY, SECTION_COPY } from '../../../lib/admin/dashboard/copy';
import { AdminSubmit } from '../fields';

/** Applies the feed's filters, and says so while the entries are on their way. */
export function FilterButton() {
  const { pending } = useFormStatus();
  return <AdminSubmit label={ACTIVITY_COPY.apply} pending={SECTION_COPY.loading} busy={pending} />;
}
