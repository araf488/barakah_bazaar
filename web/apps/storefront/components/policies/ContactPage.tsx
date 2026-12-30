import {
  Clock,
  type LucideIcon,
  Mail,
  MapPin,
  MessageCircle,
  PackageSearch,
  PackageX,
  Phone,
  Undo2,
} from 'lucide-react';
import type { ReactNode } from 'react';

import type { StorefrontLocale } from '../../i18n/messages';
import { Link } from '../../i18n/navigation';
import { CONTACT_COPY, type ContactCopy } from '../../lib/policies/contact';
import type { ShopDetails } from '../../lib/policies/shopDetails';
import { ROUTES } from '../../lib/routes';

const COUNTRY_CODE = '88';
const LINK =
  'inline-flex min-h-11 items-center font-semibold break-all text-brand underline-offset-4 hover:underline';
const SECTION_HEADING = 'mb-4 font-display text-2xl font-semibold text-ink';

function Way({ icon: Icon, label, children }: WayProps) {
  return (
    <li className="flex items-start gap-4 rounded-2xl border border-border bg-white p-5">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
        <Icon aria-hidden="true" size={20} />
      </span>
      <div className="min-w-0">
        <p className="text-sm text-subtle">{label}</p>
        {children}
      </div>
    </li>
  );
}

interface WayProps {
  icon: LucideIcon;
  label: string;
  children: ReactNode;
}

/** Every way to reach the shop that is known, or the promise that they are coming. */
function WaysToReach({ details, copy, locale }: PartProps) {
  const { phone, hasWhatsApp, email, hours, address } = details;
  if (!phone && !email) {
    return (
      <p className="max-w-3xl rounded-2xl border border-gold/40 bg-gold/10 p-5 text-ink">
        {copy.notYet}
      </p>
    );
  }
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {phone ? (
        <Way icon={Phone} label={copy.phone}>
          <a href={`tel:+${COUNTRY_CODE}${phone}`} dir="ltr" className={LINK}>
            {phone}
          </a>
        </Way>
      ) : null}
      {phone && hasWhatsApp ? (
        <Way icon={MessageCircle} label={copy.whatsApp}>
          <a href={`https://wa.me/${COUNTRY_CODE}${phone}`} dir="ltr" className={LINK}>
            {phone}
          </a>
        </Way>
      ) : null}
      {email ? (
        <Way icon={Mail} label={copy.email}>
          <a href={`mailto:${email}`} dir="ltr" className={LINK}>
            {email}
          </a>
        </Way>
      ) : null}
      {hours ? (
        <Way icon={Clock} label={copy.hours}>
          <p className="py-2.5 font-semibold text-ink">{hours[locale]}</p>
        </Way>
      ) : null}
      {address ? (
        <Way icon={MapPin} label={copy.address}>
          <p className="py-2.5 font-semibold text-ink">{address[locale]}</p>
        </Way>
      ) : null}
    </ul>
  );
}

interface PartProps {
  details: Readonly<ShopDetails>;
  copy: ContactCopy;
  locale: StorefrontLocale;
}

function QuickHelp({ copy }: { copy: ContactCopy }) {
  const choices = [
    { ...copy.track, href: ROUTES.orders, icon: PackageSearch },
    { ...copy.cancel, href: ROUTES.orders, icon: PackageX },
    { ...copy.refund, href: ROUTES.refunds, icon: Undo2 },
  ];
  return (
    <ul className="divide-y divide-border rounded-2xl border border-border bg-white">
      {choices.map(({ title, body, href, icon: Icon }) => (
        <li key={title}>
          <Link
            href={href}
            className="flex min-h-16 items-center gap-4 px-5 py-3 transition-colors hover:bg-warm"
          >
            <Icon aria-hidden="true" size={20} className="shrink-0 text-brand" />
            <span>
              <span className="block font-semibold text-ink">{title}</span>
              <span className="block text-sm text-subtle">{body}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Who the shop is on paper, as far as it is known. */
function BusinessDetails({ details, copy, locale }: PartProps) {
  const rows = [
    [copy.legalName, details.legalName?.[locale]],
    [copy.tradeLicence, details.tradeLicence],
    [copy.dbid, details.dbid],
  ].filter(([, value]) => value);
  if (rows.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="business-title">
      <h2 id="business-title" className={SECTION_HEADING}>
        {copy.business}
      </h2>
      <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-3">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-subtle">{label}</dt>
            <dd className="font-semibold break-words text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** How to reach the shop, what a shopper can do without waiting, and how a complaint is handled. */
export function ContactPage({ details, locale }: Omit<PartProps, 'copy'>) {
  const copy = CONTACT_COPY[locale];
  return (
    <div className="mx-auto max-w-4xl space-y-12 px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <header className="max-w-3xl space-y-4">
        <h1 className="font-display text-3xl font-semibold text-ink sm:text-4xl">{copy.title}</h1>
        <p className="text-lg leading-relaxed text-ink/80">{copy.intro}</p>
      </header>
      <section aria-labelledby="reach-title">
        <h2 id="reach-title" className={SECTION_HEADING}>
          {copy.reach}
        </h2>
        <WaysToReach details={details} copy={copy} locale={locale} />
      </section>
      <section aria-labelledby="quick-title">
        <h2 id="quick-title" className={SECTION_HEADING}>
          {copy.quick}
        </h2>
        <QuickHelp copy={copy} />
      </section>
      <section
        aria-labelledby="complaint-title"
        className="max-w-3xl space-y-3 leading-relaxed text-ink/80"
      >
        <h2 id="complaint-title" className={SECTION_HEADING}>
          {copy.complaint}
        </h2>
        <p>{copy.complaintIntro}</p>
        <ul className="list-disc space-y-2 pl-5 marker:text-gold">
          {copy.complaintList.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p>{copy.complaintAnswer}</p>
      </section>
      <BusinessDetails details={details} copy={copy} locale={locale} />
    </div>
  );
}
