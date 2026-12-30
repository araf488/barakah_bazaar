import { setRequestLocale } from 'next-intl/server';

import { PolicyPage } from '../../../components/policies/PolicyPage';
import type { StorefrontLocale } from '../../../i18n/messages';
import { policyMetadata } from '../../../lib/policies/pageMetadata';
import { TERMS } from '../../../lib/policies/terms';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props) {
  const locale = (await params).locale as StorefrontLocale;
  return policyMetadata(locale, TERMS.path, TERMS.text[locale]);
}

export default async function TermsPage({ params }: Props) {
  const locale = (await params).locale as StorefrontLocale;
  setRequestLocale(locale);
  return <PolicyPage policy={TERMS} locale={locale} />;
}
