'use client';

import { ChevronDown, KeyRound, LogOut, Store, UserRound } from 'lucide-react';
import Link from 'next/link';
import { type FocusEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';

import { ACCOUNT_MENU_COPY } from '../../lib/admin/account/copy';
import { staffSignOutAction } from '../../lib/admin/actions';
import { fill } from '../../lib/admin/plural';
import { ADMIN_ROUTES, SHOP_ROUTES } from '../../lib/admin/routes';

const ITEM =
  'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-ink transition-colors hover:bg-warm hover:text-brand';

function Panel({
  id,
  name,
  email,
  role,
  onChoose,
}: AccountMenuProps & { id: string; onChoose: () => void }) {
  return (
    <div
      id={id}
      className="absolute top-full right-0 mt-2 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-border bg-white p-2 shadow-xl shadow-ink/10"
    >
      <div className="px-3 pt-2 pb-3">
        <p className="text-sm font-semibold break-words text-ink">{name}</p>
        <p dir="ltr" className="text-xs break-all text-subtle">
          {email}
        </p>
        <p className="mt-1 text-xs font-semibold text-brand">{role}</p>
      </div>
      <nav aria-label={ACCOUNT_MENU_COPY.label} className="border-y border-border py-2">
        <ul>
          <li>
            <Link href={ADMIN_ROUTES.account} onClick={onChoose} className={ITEM}>
              <UserRound aria-hidden="true" size={18} className="shrink-0" />
              {ACCOUNT_MENU_COPY.profile}
            </Link>
          </li>
          <li>
            <Link href={ADMIN_ROUTES.accountSecurity} onClick={onChoose} className={ITEM}>
              <KeyRound aria-hidden="true" size={18} className="shrink-0" />
              {ACCOUNT_MENU_COPY.security}
            </Link>
          </li>
          <li>
            <a href={SHOP_ROUTES.home} className={ITEM}>
              <Store aria-hidden="true" size={18} className="shrink-0" />
              {ACCOUNT_MENU_COPY.shop}
            </a>
          </li>
        </ul>
      </nav>
      <form action={staffSignOutAction} className="pt-2">
        <button type="submit" className={ITEM}>
          <LogOut aria-hidden="true" size={18} className="shrink-0" />
          {ACCOUNT_MENU_COPY.signOut}
        </button>
      </form>
    </div>
  );
}

interface AccountMenuProps {
  name: string;
  email: string;
  role: string;
}

/**
 * The staff member's own menu, behind the user icon in the top right corner. It closes on
 * Escape, which gives the focus back to the icon, on a press outside it, and once the focus has
 * moved on.
 */
export function AccountMenu(who: AccountMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const close = () => setIsOpen(false);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [isOpen]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && isOpen) {
      close();
      buttonRef.current?.focus();
    }
  };
  const onBlur = (event: FocusEvent) => {
    // Without a next element the press was on something that takes no focus, or in another window.
    if (event.relatedTarget && !rootRef.current?.contains(event.relatedTarget)) {
      close();
    }
  };

  return (
    <div ref={rootRef} onKeyDown={onKeyDown} onBlur={onBlur} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label={fill(ACCOUNT_MENU_COPY.open, { name: who.name })}
        aria-expanded={isOpen}
        aria-controls={isOpen ? panelId : undefined}
        onClick={() => setIsOpen((wasOpen) => !wasOpen)}
        className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full text-sm font-semibold text-white transition-colors focus-visible:outline-gold lg:pr-3 lg:pl-1 lg:text-ink lg:hover:bg-warm lg:focus-visible:outline-brand"
      >
        <span className="flex size-9 items-center justify-center rounded-full bg-gold text-brand-dark">
          <UserRound aria-hidden="true" size={20} />
        </span>
        <span className="hidden max-w-48 truncate lg:block">{who.name}</span>
        <ChevronDown
          aria-hidden="true"
          size={16}
          className={`hidden transition-transform motion-reduce:transition-none lg:block ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>
      {isOpen ? <Panel id={panelId} {...who} onChoose={close} /> : null}
    </div>
  );
}
