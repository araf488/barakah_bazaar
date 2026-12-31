import { getTranslations, setRequestLocale } from 'next-intl/server';

import { AddressBook } from '../../../components/account/AddressBook';
import type { StorefrontLocale } from '../../../i18n/messages';
import { Link, redirect } from '../../../i18n/navigation';
import { getAddressBook } from '../../../lib/account/addresses';
import { signOutAction } from '../../../lib/auth/actions';
import { getCurrentUser } from '../../../lib/auth/session';
import { LIVE_PAGES, ROUTES } from '../../../lib/routes';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props) {
  const t = await getTranslations({ locale: (await params).locale as StorefrontLocale });
  return {
    title: `${t('account.title')} · ${t('pdp.titleSuffix')}`,
    robots: { index: false, follow: false },
  };
}

/**
 * The signed-in customer's page: profile, ways into their orders, saved products, reviews and sign-in
 * security, and the address book. A visitor who is not signed in is sent to sign in and brought back.
 */
export default async function AccountPage({ params }: Props) {
  const { locale } = await params;
  const appLocale = locale as StorefrontLocale;
  setRequestLocale(appLocale);
  const user = await getCurrentUser();
  if (!user) {
    redirect({
      href: { pathname: ROUTES.signIn, query: { next: ROUTES.account } },
      locale: appLocale,
    });
    return null;
  }
  const [book, t] = await Promise.all([getAddressBook(), getTranslations()]);

  return (
    <div className="mx-auto max-w-4xl space-y-10 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-3xl font-semibold text-ink">{t('account.title')}</h1>
        <form action={signOutAction}>
          <button
            type="submit"
            className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm font-medium text-subtle transition hover:border-brand hover:bg-warm hover:text-brand active:scale-95"
          >
            {t('auth.signOut')}
          </button>
        </form>
      </div>
      <section
        aria-labelledby="profile-title"
        className="rounded-2xl border border-border bg-white p-5"
      >
        <h2 id="profile-title" className="mb-3 text-sm font-semibold text-subtle">
          {t('account.profile')}
        </h2>
        <p className="font-display text-xl font-semibold text-ink">{user.fullName ?? user.email}</p>
        <dl className="mt-2 grid gap-1 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-4">
          <dt className="text-subtle">{t('account.email')}</dt>
          <dd className="text-ink">{user.email}</dd>
          {user.phone ? (
            <>
              <dt className="text-subtle">{t('account.phone')}</dt>
              <dd className="text-ink">
                <span dir="ltr">{user.phone}</span>
                {user.phoneVerified ? null : (
                  <span className="ml-2 text-xs text-subtle">({t('account.phoneUnverified')})</span>
                )}
              </dd>
            </>
          ) : null}
        </dl>
      </section>
      {LIVE_PAGES.orders ? (
        <section
          aria-labelledby="orders-title"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-white p-5"
        >
          <div>
            <h2 id="orders-title" className="font-display text-xl font-semibold text-ink">
              {t('account.orders')}
            </h2>
            <p className="mt-1 text-sm text-subtle">{t('account.ordersHint')}</p>
          </div>
          <Link
            href={ROUTES.orders}
            className="inline-flex min-h-11 items-center rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-light active:scale-[0.98]"
          >
            {t('account.ordersLink')}
          </Link>
        </section>
      ) : null}
      {LIVE_PAGES.wishlist ? (
        <section
          aria-labelledby="wishlist-title"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-white p-5"
        >
          <div>
            <h2 id="wishlist-title" className="font-display text-xl font-semibold text-ink">
              {t('account.wishlist')}
            </h2>
            <p className="mt-1 text-sm text-subtle">{t('account.wishlistHint')}</p>
          </div>
          <Link
            href={ROUTES.wishlist}
            className="inline-flex min-h-11 items-center rounded-xl border border-border bg-white px-5 text-sm font-semibold text-ink transition hover:border-brand hover:text-brand active:scale-[0.98]"
          >
            {t('account.wishlistLink')}
          </Link>
        </section>
      ) : null}
      {LIVE_PAGES.security ? (
        <section
          aria-labelledby="security-title"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-white p-5"
        >
          <div>
            <h2 id="security-title" className="font-display text-xl font-semibold text-ink">
              {t('account.security')}
            </h2>
            <p className="mt-1 text-sm text-subtle">{t('account.securityHint')}</p>
          </div>
          <Link
            href={ROUTES.security}
            className="inline-flex min-h-11 items-center rounded-xl border border-border bg-white px-5 text-sm font-semibold text-ink transition hover:border-brand hover:text-brand active:scale-[0.98]"
          >
            {t('account.securityLink')}
          </Link>
        </section>
      ) : null}
      {LIVE_PAGES.reviews ? (
        <section
          aria-labelledby="reviews-title"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-white p-5"
        >
          <div>
            <h2 id="reviews-title" className="font-display text-xl font-semibold text-ink">
              {t('account.reviews')}
            </h2>
            <p className="mt-1 text-sm text-subtle">{t('account.reviewsHint')}</p>
          </div>
          <Link
            href={ROUTES.reviews}
            className="inline-flex min-h-11 items-center rounded-xl border border-border bg-white px-5 text-sm font-semibold text-ink transition hover:border-brand hover:text-brand active:scale-[0.98]"
          >
            {t('account.reviewsLink')}
          </Link>
        </section>
      ) : null}
      <section aria-labelledby="addresses-title">
        <h2 id="addresses-title" className="mb-4 font-display text-2xl font-semibold text-ink">
          {t('account.addresses')}
        </h2>
        {book.ok ? (
          <AddressBook addresses={book.addresses} />
        ) : (
          <p
            role="alert"
            className="rounded-2xl border border-border bg-white px-6 py-10 text-center text-sm text-subtle"
          >
            {t('address.loadError')}
          </p>
        )}
      </section>
    </div>
  );
}
