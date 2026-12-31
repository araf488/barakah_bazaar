import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Link } from '../../i18n/navigation';
import { searchHref } from '../../lib/listing';
import { Eyebrow } from '../Eyebrow';
import { headingTags } from '../richText';

/** Rendered size of the panel photographs, for the browser to reserve space. */
const PANEL_IMAGE = { width: 800, height: 500 } as const;

type PanelKey = 'doi' | 'dates';

const PANELS: ReadonlyArray<{ key: PanelKey; image: string; background: string; action: string }> =
  [
    {
      key: 'doi',
      image: '/images/home/promo-doi.webp',
      background: 'bg-brand',
      action: 'bg-white text-brand hover:bg-cream',
    },
    {
      key: 'dates',
      image: '/images/home/promo-dates.webp',
      background: 'bg-ink',
      action: 'bg-gold text-brand-dark hover:bg-gold-light',
    },
  ];

/**
 * Two editorial panels for the lines the shop leads with. Each opens what the shop has of that
 * line, found by its name in the reader's language: which category holds it is the admin's to
 * change. The photographs are texture at low opacity, so they carry an empty alt; a dark scrim
 * keeps the text legible over their brightest pixels.
 */
export function PromoPanels() {
  const t = useTranslations('home.promo');

  return (
    <section className="mx-auto grid max-w-7xl grid-cols-1 gap-4 px-4 py-6 sm:px-6 sm:py-10 md:grid-cols-2 lg:gap-5 lg:px-8">
      {PANELS.map(({ key, image, background, action }) => (
        <article
          key={key}
          className={`relative flex min-h-[220px] items-end overflow-hidden rounded-3xl p-6 sm:min-h-[260px] sm:p-8 ${background}`}
        >
          <img
            src={image}
            alt=""
            width={PANEL_IMAGE.width}
            height={PANEL_IMAGE.height}
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover opacity-30"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-brand-dark via-brand-dark/70 to-transparent"
          />
          <div className="relative">
            <Eyebrow className="text-gold-light">{t(`${key}Eyebrow`)}</Eyebrow>
            <h2 className="mt-2 mb-3 font-display text-3xl text-white">
              {t.rich(`${key}Title`, headingTags('text-white'))}
            </h2>
            <p className="mb-5 max-w-xs text-sm text-white/80">{t(`${key}Body`)}</p>
            <Link
              href={searchHref(t(`${key}Term`))}
              className={`inline-flex min-h-11 items-center gap-2 rounded-full px-6 text-sm font-semibold transition active:scale-95 ${action}`}
            >
              {t(`${key}Action`)}
              <ArrowRight aria-hidden="true" size={16} />
            </Link>
          </div>
        </article>
      ))}
    </section>
  );
}
