import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { Pill } from './stock/parts';

// What a customer's page and a staff member's page both draw.

const COPY = {
  enabled: 'Enabled',
  disabled: 'Disabled',
  emailConfirmed: 'Confirmed',
  emailNotConfirmed: 'Not confirmed',
} as const;

const NOTICE_TONES = {
  good: 'border-green-200 bg-green-50 text-green-800',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
} as const;

export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-subtle underline-offset-4 hover:text-brand hover:underline"
    >
      <ChevronLeft aria-hidden="true" size={16} />
      {label}
    </Link>
  );
}

/** Whose account it is, and whether it is on. */
export function AccountHeading({ name, isActive }: { name: string; isActive: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <h1 className="min-w-0 font-display text-3xl font-semibold break-words text-ink">{name}</h1>
      <Pill tone={isActive ? 'good' : 'bad'}>{isActive ? COPY.enabled : COPY.disabled}</Pill>
    </div>
  );
}

/** What was done on the page before, said on the page it led to. */
export function ArrivalNotice({
  tone,
  children,
}: {
  tone: keyof typeof NOTICE_TONES;
  children: ReactNode;
}) {
  return (
    <p
      role="status"
      className={`rounded-xl border px-4 py-3 text-sm font-medium break-words ${NOTICE_TONES[tone]}`}
    >
      {children}
    </p>
  );
}

/** The facts about an account, as a card. */
export function Facts({
  id,
  heading,
  children,
}: {
  id: string;
  heading: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="space-y-4 rounded-2xl border border-border bg-white p-5"
    >
      <h2 id={id} className="font-display text-xl font-semibold text-ink">
        {heading}
      </h2>
      <dl className="grid gap-4 sm:grid-cols-2">{children}</dl>
    </section>
  );
}

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-xs font-semibold text-subtle">{label}</dt>
      <dd className="text-sm text-ink">{children}</dd>
    </div>
  );
}

/** An address, and whether its owner has proved it is theirs; `hint` says what follows if not. */
export function EmailFact({
  email,
  isVerified,
  hint,
}: {
  email: string;
  isVerified: boolean;
  hint: string;
}) {
  return (
    <>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span dir="ltr" className="break-all">
          {email}
        </span>
        <Pill tone={isVerified ? 'good' : 'quiet'}>
          {isVerified ? COPY.emailConfirmed : COPY.emailNotConfirmed}
        </Pill>
      </span>
      {isVerified ? null : <span className="mt-1 block text-xs text-subtle">{hint}</span>}
    </>
  );
}

export function PhoneFact({ phone, none }: { phone: string | null; none: string }) {
  if (phone === null) {
    return none;
  }
  return (
    <a
      href={`tel:${phone}`}
      dir="ltr"
      className="inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4"
    >
      {phone}
    </a>
  );
}
