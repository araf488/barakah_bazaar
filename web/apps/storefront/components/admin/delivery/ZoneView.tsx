import { makeDefaultZoneAction, switchZoneAction } from '../../../lib/admin/delivery/actions';
import type { DeliveryZone } from '../../../lib/admin/delivery/api';
import { DELIVERY_PATH } from '../../../lib/admin/delivery/query';
import { placeKey } from '../../../lib/admin/delivery/rules';
import {
  DEFAULT_ZONE_COPY,
  IS_DEFAULT_COPY,
  ZONE_COPY,
  ZONE_OFF_COPY,
  ZONE_ON_COPY,
  ZONES_COPY,
} from '../../../lib/admin/delivery/zoneCopy';
import { fill } from '../../../lib/admin/plural';
import { ConfirmAction } from '../ConfirmAction';
import { named } from '../confirmCopy';
import { NoticeArea } from '../stock/NoticeArea';
import { Pill } from '../stock/parts';
import { RecordPage } from './parts';
import type { TakenPlace } from './PlacesField';
import { ZoneForm } from './ZoneForm';

const BACK = { href: DELIVERY_PATH, label: ZONE_COPY.back };

/** What the zones other than this one name. Those switched off keep their places too. */
const placesOf = (others: readonly DeliveryZone[]): TakenPlace[] =>
  others.flatMap((zone) =>
    zone.rules.map((place) => ({ key: placeKey(place), zone: zone.nameEn })),
  );

function DefaultNote() {
  return (
    <section className="space-y-1 rounded-2xl border border-border bg-white p-5">
      <h2 className="font-display text-xl font-semibold text-ink">{IS_DEFAULT_COPY.heading}</h2>
      <p className="text-sm text-subtle">{IS_DEFAULT_COPY.intro}</p>
    </section>
  );
}

/** Being the default, and being on: the API lets neither leave the shop without a default. */
function Status({ zone }: { zone: DeliveryZone }) {
  const { id, nameEn: name } = zone;
  if (!zone.isActive) {
    return (
      <ConfirmAction
        {...ZONE_ON_COPY}
        done={fill(ZONE_ON_COPY.done, { name })}
        action={switchZoneAction}
        fields={{ id, on: 'true' }}
      />
    );
  }
  if (zone.isDefault) {
    return <DefaultNote />;
  }
  return (
    <>
      <ConfirmAction
        {...named(DEFAULT_ZONE_COPY, name)}
        action={makeDefaultZoneAction}
        fields={{ id }}
      />
      <ConfirmAction
        {...named(ZONE_OFF_COPY, name)}
        action={switchZoneAction}
        fields={{ id, on: 'false' }}
      />
    </>
  );
}

/** One zone: its fee and places to edit, making it the default, and switching it on or off. */
export function ZoneView({
  zone,
  others,
}: {
  zone: DeliveryZone;
  others: readonly DeliveryZone[];
}) {
  return (
    <RecordPage
      back={BACK}
      title={zone.nameEn}
      pills={
        <>
          <Pill tone={zone.isActive ? 'good' : 'quiet'}>
            {zone.isActive ? ZONES_COPY.on : ZONES_COPY.off}
          </Pill>
          {zone.isDefault ? <Pill tone="good">{ZONES_COPY.isDefault}</Pill> : null}
        </>
      }
    >
      <ZoneForm zone={zone} taken={placesOf(others)} />
      <div className="space-y-4">
        <NoticeArea>
          <Status zone={zone} />
        </NoticeArea>
      </div>
    </RecordPage>
  );
}

/** A blank zone form. */
export function NewZoneView({ others }: { others: readonly DeliveryZone[] }) {
  return (
    <RecordPage back={BACK} title={ZONE_COPY.newTitle} intro={ZONE_COPY.newIntro}>
      <ZoneForm taken={placesOf(others)} />
    </RecordPage>
  );
}
