import { setRequestLocale } from 'next-intl/server';

import { ContactPage } from '../../../components/policies/ContactPage';
import type { StorefrontLocale } from '../../../i18n/messages';
import { CONTACT_COPY } from '../../../lib/policies/contact';
import { policyMetadata } from '../../../lib/policies/pageMetadata';
import { SHOP_DETAILS } from '../../../lib/policies/shopDetails';
import { ROUTES } from '../../../lib/routes';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props) {
  const locale = (await params).locale as StorefrontLocale;
  return policyMetadata(locale, ROUTES.contact, CONTACT_COPY[locale]);
}

export default async function ContactRoute({ params }: Props) {
  const locale = (await params).locale as StorefrontLocale;
  setRequestLocale(locale);
  return <ContactPage details={SHOP_DETAILS} locale={locale} />;
}
