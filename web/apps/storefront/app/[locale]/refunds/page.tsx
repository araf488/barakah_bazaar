import { setRequestLocale } from 'next-intl/server';

import { PolicyPage } from '../../../components/policies/PolicyPage';
import type { StorefrontLocale } from '../../../i18n/messages';
import { policyMetadata } from '../../../lib/policies/pageMetadata';
import { REFUND_POLICY } from '../../../lib/policies/refunds';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props) {
  const locale = (await params).locale as StorefrontLocale;
  return policyMetadata(locale, REFUND_POLICY.path, REFUND_POLICY.text[locale]);
}

export default async function RefundsPage({ params }: Props) {
  const locale = (await params).locale as StorefrontLocale;
  setRequestLocale(locale);
  return <PolicyPage policy={REFUND_POLICY} locale={locale} />;
}
