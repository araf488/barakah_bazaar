import type { AdminPromotion, PromotionPage } from '../../../../lib/admin/promotions/api';

export const NOW = new Date('2026-12-20T00:00:00.000Z');

export const promotion = (over: Partial<AdminPromotion> = {}): AdminPromotion => ({
  id: 'pr1',
  code: 'EID25',
  nameEn: 'Eid sale',
  nameBn: null,
  type: 'PERCENTAGE',
  value: 25,
  minSubtotalPoysha: 0,
  maxDiscountPoysha: null,
  startsAt: '2026-12-01T03:00:00.000Z',
  endsAt: null,
  usageLimit: null,
  perCustomerLimit: null,
  isActive: true,
  isPublic: false,
  ...over,
});

export const promotionPage = (
  items: AdminPromotion[] = [promotion()],
  over: Partial<PromotionPage> = {},
) => ({
  ok: true as const,
  data: { items, total: items.length, page: 1, pageSize: 50, ...over },
});
