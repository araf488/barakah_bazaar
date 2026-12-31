import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ComponentProps, ReactNode } from 'react';

import { Link } from '../../i18n/navigation';

interface SectionHeadingProps {
  id: string;
  children: ReactNode;
  /** The full list this section is a taste of. */
  href: ComponentProps<typeof Link>['href'];
  /** What the list holds, read out after "See all" so each such link says where it goes. */
  listName: string;
}

/** A section's title with the way to everything in it on the same line. */
export function SectionHeading({ id, children, href, listName }: SectionHeadingProps) {
  const t = useTranslations('home');

  return (
    <div className="mb-4 flex items-center justify-between gap-4 sm:mb-6">
      <h2 id={id} className="font-display text-2xl leading-tight text-ink sm:text-3xl">
        {children}
      </h2>
      <Link
        href={href}
        className="-mr-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-brand underline-offset-4 hover:underline"
      >
        {/* One flex item, so the space between the words and the hidden name survives. */}
        <span>
          {t.rich('seeAll', {
            name: listName,
            hidden: (chunks) => <span className="sr-only">{chunks}</span>,
          })}
        </span>
        <ArrowRight aria-hidden="true" size={16} />
      </Link>
    </div>
  );
}
