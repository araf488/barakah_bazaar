'use client';

import { formatCount } from '@barakah/ui';
import { House, LayoutGrid, LogIn, Search, ShoppingBag, UserRound } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { Link, usePathname } from '../../i18n/navigation';
import { openCart } from '../../lib/cartEvents';
import { CATEGORY_PATH_PREFIX, ROUTES } from '../../lib/routes';
import { openSearch } from '../../lib/searchEvents';

const ITEM =
  'flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-subtle transition-colors hover:text-brand active:bg-warm aria-[current=page]:text-brand';

function Item({ icon, label, badge }: { icon: ReactNode; label: string; badge?: string }) {
  return (
    <>
      <span className="relative">
        {icon}
        {badge ? (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 text-[10px] font-bold text-brand-dark"
          >
            {badge}
          </span>
        ) : null}
      </span>
      {label}
    </>
  );
}

/**
 * Phones only: Home, Products, Search, Cart and Account within thumb reach. Products opens the
 * full list, whose chips lead to each category. The header hides its own cart and search buttons below this breakpoint so nothing shows
 * twice. Account opens the account page once signed in, sign-in before.
 */
export function BottomNav({ cartCount, signedIn }: { cartCount: number; signedIn: boolean }) {
  const t = useTranslations();
  const locale = useLocale();
  const pathname = usePathname();
  const onHome = pathname === ROUTES.home;
  const onProducts =
    pathname === ROUTES.products ||
    pathname === ROUTES.offers ||
    pathname.startsWith(CATEGORY_PATH_PREFIX);
  const onAccount = pathname === ROUTES.account;
  const badge = cartCount > 0 ? formatCount(cartCount, locale) : undefined;

  return (
    <nav
      aria-label={t('nav.label')}
      className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <Link href={ROUTES.home} aria-current={onHome ? 'page' : undefined} className={ITEM}>
        <Item icon={<House aria-hidden="true" size={20} />} label={t('header.home')} />
      </Link>
      <Link href={ROUTES.products} aria-current={onProducts ? 'page' : undefined} className={ITEM}>
        <Item icon={<LayoutGrid aria-hidden="true" size={20} />} label={t('nav.products')} />
      </Link>
      <button type="button" onClick={() => openSearch()} className={ITEM}>
        <Item icon={<Search aria-hidden="true" size={20} />} label={t('nav.search')} />
      </button>
      <button
        type="button"
        onClick={openCart}
        aria-label={t('cart.open', { count: cartCount })}
        className={ITEM}
      >
        <Item
          icon={<ShoppingBag aria-hidden="true" size={20} />}
          label={t('nav.cart')}
          {...(badge ? { badge } : {})}
        />
      </button>
      {signedIn ? (
        <Link href={ROUTES.account} aria-current={onAccount ? 'page' : undefined} className={ITEM}>
          <Item icon={<UserRound aria-hidden="true" size={20} />} label={t('account.nav')} />
        </Link>
      ) : (
        <Link href={ROUTES.signIn} className={ITEM}>
          <Item icon={<LogIn aria-hidden="true" size={20} />} label={t('header.signIn')} />
        </Link>
      )}
    </nav>
  );
}
