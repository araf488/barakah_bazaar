import { Plus } from 'lucide-react';
import Link from 'next/link';

import type { DeliveryZone } from '../../../lib/admin/delivery/api';
import { feeText, placesText } from '../../../lib/admin/delivery/format';
import { DELIVERY_PATH, NEW_ZONE_PATH, zonePath } from '../../../lib/admin/delivery/query';
import { ZONES_COPY } from '../../../lib/admin/delivery/zoneCopy';
import type { Loaded } from '../../../lib/admin/orders/api';
import { countLabel } from '../../../lib/admin/plural';
import { PRIMARY_LINK } from '../fields';
import { EmptyList, LoadFailed, Pill } from '../stock/parts';
import { DeliveryTabs } from './DeliveryTabs';
import { ListPage } from './parts';

/** Which addresses pay a zone's fee. */
function Coverage({ zone }: { zone: DeliveryZone }) {
  const named = zone.rules.length > 0 ? placesText(zone.rules) : null;
  return (
    <span className="block text-sm break-words text-ink">
      {zone.isDefault ? <span className="block">{ZONES_COPY.everywhereElse}</span> : null}
      {named ?? (zone.isDefault ? null : ZONES_COPY.noPlaces)}
    </span>
  );
}

function ZoneRow({ zone }: { zone: DeliveryZone }) {
  return (
    <li>
      <Link
        href={zonePath(zone.id)}
        className="grid gap-x-6 gap-y-1 rounded-xl border border-border bg-white px-4 py-3 transition-colors hover:border-brand sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
      >
        <span className="min-w-0 space-y-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 text-sm font-semibold break-words text-ink">
              {zone.nameEn}
            </span>
            {zone.isDefault ? <Pill tone="good">{ZONES_COPY.isDefault}</Pill> : null}
            {zone.isActive ? null : <Pill tone="quiet">{ZONES_COPY.off}</Pill>}
          </span>
          <Coverage zone={zone} />
        </span>
        <span className="flex flex-wrap gap-x-3 text-sm tabular-nums sm:block sm:text-right">
          {feeText(zone).map((line, index) => (
            <span
              key={line}
              className={index === 0 ? 'block font-semibold text-ink' : 'block text-subtle'}
            >
              {line}
            </span>
          ))}
        </span>
      </Link>
    </li>
  );
}

function Results({ result }: { result: Loaded<DeliveryZone[]> }) {
  if (!result.ok) {
    return <LoadFailed message={ZONES_COPY.loadError} retryHref={DELIVERY_PATH} />;
  }
  const zones = result.data;
  if (zones.length === 0) {
    return <EmptyList message={ZONES_COPY.empty} />;
  }
  const onFirst = [
    ...zones.filter((zone) => zone.isActive),
    ...zones.filter((zone) => !zone.isActive),
  ];
  return (
    <div className="space-y-4">
      {zones.some((zone) => zone.isDefault && zone.isActive) ? null : (
        <p
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900"
        >
          {ZONES_COPY.noDefault}
        </p>
      )}
      <ul className="space-y-1.5">
        {onFirst.map((zone) => (
          <ZoneRow key={zone.id} zone={zone} />
        ))}
      </ul>
    </div>
  );
}

/** Every delivery zone, those switched on first. */
export function ZonesView({ result }: { result: Loaded<DeliveryZone[]> }) {
  return (
    <ListPage
      title={ZONES_COPY.title}
      count={result.ok ? countLabel(ZONES_COPY.count, result.data.length) : null}
      add={
        <Link href={NEW_ZONE_PATH} className={PRIMARY_LINK}>
          <Plus aria-hidden="true" size={16} />
          {ZONES_COPY.add}
        </Link>
      }
      tabs={<DeliveryTabs current="zones" />}
      intro={ZONES_COPY.intro}
    >
      <Results result={result} />
    </ListPage>
  );
}
