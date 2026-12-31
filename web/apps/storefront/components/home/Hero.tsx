import { ArrowRight, Snowflake } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Link } from '../../i18n/navigation';
import { ROUTES } from '../../lib/routes';
import { Eyebrow } from '../Eyebrow';
import { headingTags } from '../richText';

/** The two hero image widths shipped in public/; the browser picks one by viewport. */
const HERO_IMAGE = {
  src: '/images/home/hero-1000.webp',
  srcSet: '/images/home/hero-600.webp 600w, /images/home/hero-1000.webp 1000w',
  sizes: '(min-width: 1024px) 45vw, 100vw',
  width: 1000,
  height: 1200,
} as const;

/**
 * The headline and one action. Kept short so products start on the first screen: on a phone the
 * market photograph lies behind the words, on a wide screen it stands beside them. The floating
 * card states the one delivery fact the API guarantees (cold-chain slots); a phone finds the
 * same fact further down the page.
 */
export function Hero() {
  const t = useTranslations('home.hero');

  return (
    <section className="relative grid bg-brand lg:min-h-[22rem] lg:grid-cols-[55fr_45fr]">
      <div className="relative z-10 flex items-center bg-brand/90 px-5 py-9 sm:px-12 sm:py-10 lg:bg-transparent lg:px-16 xl:px-20">
        <div className="max-w-xl animate-fade-in">
          <Eyebrow className="mb-3 text-gold-light">{t('eyebrow')}</Eyebrow>
          <h1 className="mb-3 font-display text-4xl leading-[1.15] text-white sm:text-5xl lg:text-[3.25rem]">
            {t.rich('title', headingTags('text-gold'))}
          </h1>
          <p className="mb-6 max-w-md text-base leading-relaxed text-white/85 lg:text-lg">
            {t('body')}
          </p>
          <Link
            href={ROUTES.products}
            className="inline-flex min-h-12 items-center gap-2 rounded-full bg-gold px-7 font-semibold text-brand-dark shadow-lg shadow-brand-dark/30 transition hover:bg-gold-light active:scale-95"
          >
            {t('action')}
            <ArrowRight aria-hidden="true" size={18} />
          </Link>
        </div>
      </div>
      <div className="absolute inset-0 overflow-hidden lg:relative">
        <img
          src={HERO_IMAGE.src}
          srcSet={HERO_IMAGE.srcSet}
          sizes={HERO_IMAGE.sizes}
          width={HERO_IMAGE.width}
          height={HERO_IMAGE.height}
          alt={t('imageAlt')}
          fetchPriority="high"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute top-8 right-6 hidden max-w-[15rem] animate-float rounded-2xl bg-white px-5 py-4 shadow-2xl lg:block">
          <p className="flex items-center gap-1.5 text-sm font-bold text-brand">
            <Snowflake aria-hidden="true" size={14} />
            {t('cardTitle')}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-subtle">{t('cardBody')}</p>
        </div>
      </div>
    </section>
  );
}
