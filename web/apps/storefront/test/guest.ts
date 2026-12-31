import type { GuestOrder } from '../lib/guest/api';
import type { GuestDetails } from '../lib/guest/details';
import { order } from './checkout';

const REQUEST_KEY = '5f0c1c1e-8a55-4a8e-9a70-1f6f0a4a1a11';

export const guestDetails = (overrides: Partial<GuestDetails> = {}): GuestDetails => ({
  recipientName: 'Test Guest',
  phone: '01712345678',
  division: 'Dhaka',
  district: 'Dhaka',
  unit: 'Savar',
  addressLine: 'House 12, Road 4',
  requestKey: REQUEST_KEY,
  ...overrides,
});

export const guestOrder = (overrides: Partial<GuestOrder> = {}): GuestOrder => {
  const {
    status,
    paymentMethod,
    paymentStatus,
    paymentHeld,
    subtotalPoysha,
    deliveryFeePoysha,
    discountPoysha,
    totalPoysha,
    placedAt,
    deliveredAt,
    items,
  } = order();
  return {
    orderNumber: 'BB-20261231-000042',
    status,
    paymentMethod,
    paymentStatus,
    paymentHeld,
    district: 'Dhaka',
    unit: 'Savar',
    subtotalPoysha,
    deliveryFeePoysha,
    discountPoysha,
    totalPoysha,
    placedAt,
    deliveredAt,
    items,
    events: [{ toStatus: 'PLACED', createdAt: placedAt }],
    ...overrides,
  };
};
