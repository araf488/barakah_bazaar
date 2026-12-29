'use client';

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

import { fill } from '../../../lib/admin/plural';
import { ROLE_LABELS } from '../../../lib/admin/roles';
import { ADMIN_ROUTES } from '../../../lib/admin/routes';
import { LINK_COPY } from '../../../lib/admin/staff/copy';
import type { InvitationLink } from '../../../lib/admin/staff/invitationState';
import { formatOrderDate } from '../../../lib/orders/format';
import { QUIET_BUTTON } from '../fields';

interface Links {
  /** Shows a link, in place of an older one for the same invitation, which no longer works. */
  show: (link: InvitationLink) => void;
  /** Takes away the link of an invitation that was withdrawn. */
  drop: (invitationId: string) => void;
}

const LinksContext = createContext<Links>({ show: () => undefined, drop: () => undefined });

export const useInvitationLinks = () => useContext(LinksContext);

/** The page the link opens is part of this same portal, so it has this page's origin. */
const addressOf = (token: string): string =>
  `${window.location.origin}${ADMIN_ROUTES.acceptInvitation}?${new URLSearchParams({ token })}`;

const focusOnShow = (element: HTMLElement | null) => element?.focus();

function LinkBox({ link: { invitation, token } }: { link: InvitationLink }) {
  const headingId = useId();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [said, setSaid] = useState('');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(addressOf(token));
      setSaid(LINK_COPY.copied);
    } catch {
      // No clipboard, or the browser said no.
      input.current?.select();
      setSaid(LINK_COPY.notCopied);
    }
  };
  return (
    <div
      ref={focusOnShow}
      role="group"
      tabIndex={-1}
      aria-labelledby={headingId}
      className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900"
    >
      <h2 id={headingId} className="font-display text-xl font-semibold break-all">
        {fill(LINK_COPY.heading, { email: invitation.email })}
      </h2>
      <p>{fill(LINK_COPY.what, { date: formatOrderDate(invitation.expiresAt, 'en') })}</p>
      <p>{fill(LINK_COPY.warning, { role: ROLE_LABELS[invitation.role] })}</p>
      <div>
        <label htmlFor={inputId} className="mb-1.5 block font-semibold">
          {LINK_COPY.label}
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={input}
            id={inputId}
            readOnly
            dir="ltr"
            value={addressOf(token)}
            onFocus={(event) => event.target.select()}
            className="min-h-11 min-w-0 flex-1 basis-64 rounded-xl border border-border bg-white px-4 font-mono text-sm text-ink"
          />
          <button type="button" onClick={copy} className={QUIET_BUTTON}>
            {LINK_COPY.copy}
          </button>
        </div>
        <p role="status" className="mt-1 min-h-5 font-medium">
          {said}
        </p>
      </div>
    </div>
  );
}

/**
 * Room at the top of the page for links that have to be handed over. They stay until the page is
 * left, since they cannot be seen again, and the newest is on top with the focus.
 */
export function InvitationLinks({ children }: { children: ReactNode }) {
  const [links, setLinks] = useState<readonly InvitationLink[]>([]);
  const drop = useCallback(
    (id: string) => setLinks((all) => all.filter((link) => link.invitation.id !== id)),
    [],
  );
  const show = useCallback(
    (link: InvitationLink) =>
      setLinks((all) => [link, ...all.filter((old) => old.invitation.id !== link.invitation.id)]),
    [],
  );
  const value = useMemo(() => ({ show, drop }), [show, drop]);
  return (
    <LinksContext.Provider value={value}>
      {links.map((link) => (
        <LinkBox key={link.token} link={link} />
      ))}
      {children}
    </LinksContext.Provider>
  );
}
