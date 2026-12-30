import type { ReactNode } from 'react';

import { ACCOUNT_COPY } from '../../../lib/admin/account/copy';
import { ADMIN_ROUTES } from '../../../lib/admin/routes';
import { SectionTabs } from '../SectionTabs';

/** A staff member's own two pages: the heading, the tabs between them, and the one open. */
export function AccountPage({
  current,
  children,
}: {
  current: 'profile' | 'security';
  children: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="font-display text-3xl font-semibold text-ink">{ACCOUNT_COPY.title}</h1>
      <SectionTabs
        label={ACCOUNT_COPY.tabs}
        tabs={[
          {
            label: ACCOUNT_COPY.profile,
            href: ADMIN_ROUTES.account,
            current: current === 'profile',
          },
          {
            label: ACCOUNT_COPY.security,
            href: ADMIN_ROUTES.accountSecurity,
            current: current === 'security',
          },
        ]}
      />
      {children}
    </div>
  );
}
