import type { DeliverySlot, DeliveryZone } from '../../../../lib/admin/delivery/api';

export const zone = (over: Partial<DeliveryZone> = {}): DeliveryZone => ({
  id: 'z1',
  nameEn: 'Inner Dhaka',
  nameBn: null,
  feePoysha: 6000,
  freeAbovePoysha: 150000,
  isDefault: false,
  isActive: true,
  rules: [{ division: 'Dhaka', district: 'Dhaka', unit: 'Gulshan' }],
  ...over,
});

export const theDefault = (over: Partial<DeliveryZone> = {}): DeliveryZone =>
  zone({
    id: 'z9',
    nameEn: 'Rest of Bangladesh',
    feePoysha: 13000,
    freeAbovePoysha: null,
    isDefault: true,
    rules: [],
    ...over,
  });

export const slot = (over: Partial<DeliverySlot> = {}): DeliverySlot => ({
  id: 's1',
  warehouseId: 'h1',
  labelEn: 'Morning',
  labelBn: null,
  startMinute: 540,
  endMinute: 660,
  daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
  capacity: 20,
  cutoffMinutes: 60,
  supportsPerishable: false,
  isActive: true,
  openOrders: 0,
  ...over,
});
