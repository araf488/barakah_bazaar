/** The delivery section's addresses: zones at its root, slots beneath it. */
export const DELIVERY_PATH = '/admin/delivery';
export const NEW_ZONE_PATH = `${DELIVERY_PATH}/new`;
export const SLOTS_PATH = `${DELIVERY_PATH}/slots`;
export const NEW_SLOT_PATH = `${SLOTS_PATH}/new`;

const HUB_PARAM = 'hub';

export const zonePath = (id: string): string => `${DELIVERY_PATH}/${encodeURIComponent(id)}`;
export const slotPath = (id: string): string => `${SLOTS_PATH}/${encodeURIComponent(id)}`;

/** The blank slot form, with a hub already chosen when one is given. */
export const newSlotHref = (hubId?: string): string =>
  hubId ? `${NEW_SLOT_PATH}?${new URLSearchParams({ [HUB_PARAM]: hubId })}` : NEW_SLOT_PATH;

/** The hub `newSlotHref` named. */
export const parseSlotHub = (
  params: Record<string, string | string[] | undefined> | undefined,
): string | undefined => {
  const value = params?.[HUB_PARAM];
  return (Array.isArray(value) ? value[0] : value) || undefined;
};
