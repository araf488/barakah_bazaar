import { CalendarClock, type LucideIcon, Snowflake, Wallet } from 'lucide-react';
import { useTranslations } from 'next-intl';

/**
 * Three facts the API enforces, in the order a shopper meets them: perishables only ride
 * cold-van slots, a slot is picked at checkout, payment is cash, or online
 * while the shop takes it. They replace the
 * Figma's trust badges ("100% Halal Certified", "Order by 10 AM", "Easy Returns"), none of which
 * the backend or a document in this repository backs.
 */
interface Fact {
  key: 'coldChain' | 'slot' | 'payment' | 'cash';
  icon: LucideIcon;
}

const FACTS: readonly Fact[] = [
  { key: 'coldChain', icon: Snowflake },
  { key: 'slot', icon: CalendarClock },
];
const ONLINE_FACT: Fact = { key: 'payment', icon: Wallet };
const CASH_FACT: Fact = { key: 'cash', icon: Wallet };

export function DeliveryFacts({ takesOnline }: { takesOnline: boolean }) {
  const t = useTranslations('home.facts');
  const facts = takesOnline ? [...FACTS, ONLINE_FACT] : [...FACTS, CASH_FACT];

  return (
    <section aria-labelledby="facts-title" className="border-y border-border bg-warm py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 id="facts-title" className="mb-8 font-display text-2xl text-ink">
          {t('title')}
        </h2>
        <ul className="grid gap-8 sm:grid-cols-3">
          {facts.map(({ key, icon: Icon }) => (
            <li key={key} className="flex items-start gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand/10 text-brand">
                <Icon aria-hidden="true" size={22} />
              </span>
              <span>
                <span className="block text-sm font-semibold text-ink">{t(`${key}Title`)}</span>
                <span className="mt-1 block text-sm leading-relaxed text-ink/70">
                  {t(`${key}Body`)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
