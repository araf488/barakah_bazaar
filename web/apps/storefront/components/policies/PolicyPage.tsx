import { ArrowRight, ChevronDown } from 'lucide-react';

import type { StorefrontLocale } from '../../i18n/messages';
import { Link } from '../../i18n/navigation';
import { formatOrderDate } from '../../lib/orders/format';
import type { Policy, PolicyBlock, PolicySection } from '../../lib/policies/types';
import { ROUTES } from '../../lib/routes';

/** The page's own small words, kept out of the browser's label files like the policies are. */
const COPY = {
  en: { updated: 'Last changed', contents: 'On this page' },
  bn: { updated: 'সর্বশেষ বদল', contents: 'এই পাতায় যা আছে' },
} as const satisfies Record<StorefrontLocale, unknown>;

const CONTENTS_LINK =
  'flex min-h-11 items-center rounded-lg px-3 text-sm text-subtle transition-colors hover:bg-warm hover:text-brand';

function Contents({ sections }: { sections: readonly PolicySection[] }) {
  return (
    <ul>
      {sections.map((section) => (
        <li key={section.id}>
          <a href={`#${section.id}`} className={CONTENTS_LINK}>
            {section.heading}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Narrowed by hand: `Array.isArray` does not narrow a read-only array. */
const isList = (block: PolicyBlock): block is readonly string[] => Array.isArray(block);

function Block({ block }: { block: PolicyBlock }) {
  if (typeof block === 'string') {
    return <p>{block}</p>;
  }
  if (isList(block)) {
    return (
      <ul className="list-disc space-y-2 pl-5 marker:text-gold">
        {block.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    );
  }
  return (
    <p>
      <Link
        href={ROUTES[block.to]}
        className="inline-flex min-h-11 items-center gap-2 font-semibold text-brand underline-offset-4 hover:underline"
      >
        {block.text}
        <ArrowRight aria-hidden="true" size={16} className="shrink-0" />
      </Link>
    </p>
  );
}

/** One policy: its date, a list of what is on the page, and the sections themselves. */
export function PolicyPage({ policy, locale }: { policy: Policy; locale: StorefrontLocale }) {
  const { title, intro, sections } = policy.text[locale];
  const copy = COPY[locale];
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <header className="max-w-3xl space-y-4">
        <h1 className="font-display text-3xl font-semibold text-ink sm:text-4xl">{title}</h1>
        <p className="text-lg leading-relaxed text-ink/80">{intro}</p>
        <p className="text-sm text-subtle">
          {copy.updated}{' '}
          <time dateTime={policy.updatedOn}>{formatOrderDate(policy.updatedOn, locale)}</time>
        </p>
      </header>
      <div className="mt-8 gap-12 lg:mt-12 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
        <details className="group mb-8 rounded-2xl border border-border bg-white lg:hidden">
          <summary className="flex min-h-12 list-none items-center justify-between px-4 text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
            {copy.contents}
            <ChevronDown
              aria-hidden="true"
              size={18}
              className="text-brand transition-transform group-open:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <div className="border-t border-border p-2">
            <Contents sections={sections} />
          </div>
        </details>
        <nav aria-label={copy.contents} className="hidden lg:block">
          <div className="sticky top-32">
            <p className="mb-2 px-3 text-sm font-semibold text-ink">{copy.contents}</p>
            <Contents sections={sections} />
          </div>
        </nav>
        <div className="max-w-3xl space-y-10">
          {sections.map((section) => (
            <section key={section.id} id={section.id} className="scroll-mt-32">
              <h2 className="mb-3 font-display text-2xl font-semibold text-ink">
                {section.heading}
              </h2>
              <div className="space-y-3 leading-relaxed text-ink/80">
                {section.blocks.map((block) => (
                  <Block
                    key={typeof block === 'string' ? block : JSON.stringify(block)}
                    block={block}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
