import type { Metadata } from 'next';

import { LedgerView } from '../../../../components/admin/payments/LedgerView';
import { listLedger } from '../../../../lib/admin/payments/api';
import { LEDGER_COPY } from '../../../../lib/admin/payments/copy';
import { ledgerHref, parseLedgerQuery } from '../../../../lib/admin/payments/query';
import { CLAIM_RESOLVE_ROLES } from '../../../../lib/admin/payments/rules';
import { ORDER_ROLES } from '../../../../lib/admin/roles';
import { requireStaff } from '../../../../lib/admin/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: LEDGER_COPY.title };

interface Props {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

/** The payment ledger for the roles that run orders; only a super admin settles stuck refunds. */
export default async function AdminPaymentsPage({ searchParams }: Props) {
  const query = parseLedgerQuery(await searchParams);
  const user = await requireStaff(ledgerHref(query), ORDER_ROLES);
  return (
    <LedgerView
      query={query}
      result={await listLedger(query)}
      canResolve={CLAIM_RESOLVE_ROLES.includes(user.role)}
    />
  );
}
