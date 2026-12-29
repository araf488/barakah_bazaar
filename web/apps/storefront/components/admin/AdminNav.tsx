'use client';

import {
  Boxes,
  KeyRound,
  LayoutDashboard,
  type LucideIcon,
  MessageSquareText,
  Package,
  ScrollText,
  Store,
  TicketPercent,
  Truck,
  UserCog,
  Users,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

import type { AdminSection, AdminSectionKey } from '../../lib/admin/roles';
import { ADMIN_ROUTES } from '../../lib/admin/routes';

const ICONS: Readonly<Record<AdminSectionKey, LucideIcon>> = {
  overview: LayoutDashboard,
  orders: Package,
  payments: Wallet,
  delivery: Truck,
  stock: Boxes,
  catalog: Store,
  promotions: TicketPercent,
  reviews: MessageSquareText,
  customers: Users,
  staff: UserCog,
  signInSettings: KeyRound,
  auditLog: ScrollText,
};

/** The overview matches only itself; every other section also owns the pages beneath it. */
const isCurrent = (path: string, pathname: string): boolean =>
  path === ADMIN_ROUTES.home
    ? pathname === path
    : pathname === path || pathname.startsWith(`${path}/`);

/** The sections this staff member may open, the current one marked for screen readers too. */
export function AdminNav({ sections, label }: { sections: AdminSection[]; label: string }) {
  const pathname = usePathname();
  const currentRef = useRef<HTMLAnchorElement>(null);

  // The sidebar's list is longer than a low window: the page someone opened must not be below its
  // edge. Not in the phone's folded menu, where this would move the page itself.
  useEffect(() => {
    const link = currentRef.current;
    if (link?.closest('aside')) {
      link.scrollIntoView({ block: 'nearest' });
    }
  }, [pathname]);

  return (
    <nav aria-label={label}>
      <ul className="space-y-1">
        {sections.map((section) => {
          const Icon = ICONS[section.key];
          const current = isCurrent(section.path, pathname);
          return (
            <li key={section.key}>
              <Link
                ref={current ? currentRef : undefined}
                href={section.path}
                aria-current={current ? 'page' : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors focus-visible:outline-gold ${
                  current
                    ? 'bg-brand text-white'
                    : 'text-white/70 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon aria-hidden="true" size={18} className="shrink-0" />
                {section.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
