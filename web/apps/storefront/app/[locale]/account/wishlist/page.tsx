import { ChevronLeft } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { SavedProducts } from '../../../../components/wishlist/SavedProducts';
import type { StorefrontLocale } from '../../../../i18n/messages';
import { Link, redirect } from '../../../../i18n/navigation';
import { getCurrentUser } from '../../../../lib/auth/session';
import { getCart } from '../../../../lib/cart/getCart';
import { linesBySlug } from '../../../../lib/cart/view';
import { ROUTES } from '../../../../lib/routes';
import { getWishlist } from '../../../../lib/wishlist/getWishlist';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props) {
  const t = await getTranslations({ locale: (await params).locale as StorefrontLocale });
  return {
    title: `${t('wishlist.title')} · ${t('pdp.titleSuffix')}`,
    robots: { index: false, follow: false },
  };
}

/** What the customer saved for later. A visitor who is not signed in is sent to sign in and back. */
export default async function WishlistPage({ params }: Props) {
  const { locale } = await params;
  const appLocale = locale as StorefrontLocale;
  setRequestLocale(appLocale);
  if (!(await getCurrentUser())) {
    redirect({
      href: { pathname: ROUTES.signIn, query: { next: ROUTES.wishlist } },
      locale: appLocale,
    });
    return null;
  }
  const [t, result, cart] = await Promise.all([
    getTranslations('wishlist'),
    getWishlist(),
    getCart(),
  ]);

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <div>
        <Link
          href={ROUTES.account}
          className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-subtle underline-offset-4 transition-colors hover:text-brand hover:underline"
        >
          <ChevronLeft aria-hidden="true" size={16} />
          {t('back')}
        </Link>
        <h1 className="mt-2 font-display text-3xl font-semibold text-ink">{t('title')}</h1>
        <p className="mt-2 text-subtle">{t('intro')}</p>
      </div>
      <SavedProducts result={result} cartLines={linesBySlug(cart)} />
    </div>
  );
}
