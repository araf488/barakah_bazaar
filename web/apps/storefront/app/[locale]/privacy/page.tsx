import { setRequestLocale } from 'next-intl/server';

import { PolicyPage } from '../../../components/policies/PolicyPage';
import type { StorefrontLocale } from '../../../i18n/messages';
import { policyMetadata } from '../../../lib/policies/pageMetadata';
import { PRIVACY_POLICY } from '../../../lib/policies/privacy';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props) {
  const locale = (await params).locale as StorefrontLocale;
  return policyMetadata(locale, PRIVACY_POLICY.path, PRIVACY_POLICY.text[locale]);
}

export default async function PrivacyPage({ params }: Props) {
  const locale = (await params).locale as StorefrontLocale;
  setRequestLocale(locale);
  return <PolicyPage policy={PRIVACY_POLICY} locale={locale} />;
}
