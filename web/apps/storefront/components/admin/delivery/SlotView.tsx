import { switchSlotAction } from '../../../lib/admin/delivery/actions';
import type { DeliverySlot } from '../../../lib/admin/delivery/api';
import { slotTime } from '../../../lib/admin/delivery/format';
import { SLOTS_PATH } from '../../../lib/admin/delivery/query';
import {
  SLOT_COPY,
  SLOT_OFF_COPY,
  SLOT_ON_COPY,
  SLOTS_COPY,
} from '../../../lib/admin/delivery/slotCopy';
import { fill } from '../../../lib/admin/plural';
import type { Hub } from '../../../lib/admin/stock/api';
import { ConfirmAction } from '../ConfirmAction';
import { named } from '../confirmCopy';
import { NoticeArea } from '../stock/NoticeArea';
import { EmptyList, Pill } from '../stock/parts';
import { RecordPage } from './parts';
import { SlotForm } from './SlotForm';

const BACK = { href: SLOTS_PATH, label: SLOT_COPY.back };

/** The open hubs, and the closed one a slot already belongs to. */
const hubsFor = (hubs: readonly Hub[], slot?: DeliverySlot): Hub[] =>
  hubs.filter((hub) => hub.isActive || hub.id === slot?.warehouseId);

function Status({ slot }: { slot: DeliverySlot }) {
  const { id, labelEn: name } = slot;
  return slot.isActive ? (
    <ConfirmAction
      {...named(SLOT_OFF_COPY, name)}
      action={switchSlotAction}
      fields={{ id, on: 'false' }}
    />
  ) : (
    <ConfirmAction
      {...SLOT_ON_COPY}
      done={fill(SLOT_ON_COPY.done, { name })}
      action={switchSlotAction}
      fields={{ id, on: 'true' }}
    />
  );
}

/** One slot: its details to edit, and switching it on or off. */
export function SlotView({ slot, hubs }: { slot: DeliverySlot; hubs: readonly Hub[] }) {
  const isPromised = slot.openOrders > 0;
  return (
    <RecordPage
      back={BACK}
      title={slot.labelEn}
      pills={
        <Pill tone={slot.isActive ? 'good' : 'quiet'}>
          {slot.isActive ? SLOTS_COPY.on : SLOTS_COPY.off}
        </Pill>
      }
      intro={slotTime(slot)}
    >
      {/* Keyed: the fields change once orders come in, and must start from what is saved. */}
      <SlotForm key={String(isPromised)} slot={slot} hubs={hubsFor(hubs, slot)} />
      <div className="space-y-4">
        <NoticeArea>
          <Status slot={slot} />
        </NoticeArea>
      </div>
    </RecordPage>
  );
}

/** A blank slot form, for `hubId` when it is given. */
export function NewSlotView({ hubs, hubId }: { hubs: readonly Hub[]; hubId?: string | undefined }) {
  const open = hubsFor(hubs);
  const only = open.length === 1 ? open[0]?.id : undefined;
  return (
    <RecordPage back={BACK} title={SLOT_COPY.newTitle} intro={SLOT_COPY.newIntro}>
      {open.length === 0 ? (
        <EmptyList message={SLOT_COPY.noOpenHub} />
      ) : (
        <SlotForm hubs={open} hubId={hubId ?? only} />
      )}
    </RecordPage>
  );
}
