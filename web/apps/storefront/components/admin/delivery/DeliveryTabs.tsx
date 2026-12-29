import { DELIVERY_PATH, SLOTS_PATH } from '../../../lib/admin/delivery/query';
import { DELIVERY_TABS_COPY } from '../../../lib/admin/delivery/zoneCopy';
import { SectionTabs } from '../SectionTabs';

/** What delivery costs, and when it comes. */
export function DeliveryTabs({ current }: { current: 'zones' | 'slots' }) {
  return (
    <SectionTabs
      label={DELIVERY_TABS_COPY.label}
      tabs={[
        { label: DELIVERY_TABS_COPY.zones, href: DELIVERY_PATH, current: current === 'zones' },
        { label: DELIVERY_TABS_COPY.slots, href: SLOTS_PATH, current: current === 'slots' },
      ]}
    />
  );
}
