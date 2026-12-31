import { cache } from 'react';

import { type CallerContext, callApi, callApiExplained } from '../../auth/api';
import type { Loaded } from '../orders/api';
import { staffCaller } from '../session';
import { PROMOTIONS_PAGE_SIZE, type PromotionType } from './rules';

// The staff promo code routes (src/modules/promotion/promotion.controller.ts,
// AdminPromotionController). Money is in poysha; a percentage's value is whole percent.

export interface AdminPromotion {
  id: string;
  code: string;
  nameEn: string;
  nameBn: string | null;
  type: PromotionType;
  value: number;
  minSubtotalPoysha: number;
  maxDiscountPoysha: number | null;
  startsAt: string;
  endsAt: string | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  isActive: boolean;
  /** Whether visitors see the code on the shop. */
  isPublic: boolean;
}

export interface PromotionPage {
  items: AdminPromotion[];
  total: number;
  page: number;
  pageSize: number;
}

/** The whole body the API takes on create and on edit alike. */
export interface PromotionInput {
  code: string;
  nameEn: string;
  nameBn: string | null;
  type: PromotionType;
  value: number;
  minSubtotalPoysha: number;
  maxDiscountPoysha: number | null;
  startsAt: string;
  endsAt: string | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  isActive: boolean;
  isPublic: boolean;
}

const PROMOTIONS = '/admin/promotions';
const unsigned = { ok: false, status: 401 } as const;
const enc = encodeURIComponent;

export const listStaffPromotions = cache(async (page: number): Promise<Loaded<PromotionPage>> => {
  const caller = await staffCaller();
  if (!caller) {
    return unsigned;
  }
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(PROMOTIONS_PAGE_SIZE),
  });
  return callApi<PromotionPage>('GET', `${PROMOTIONS}?${params}`, caller);
});

export const getStaffPromotion = cache(async (id: string): Promise<Loaded<AdminPromotion>> => {
  const caller = await staffCaller();
  return caller ? callApi<AdminPromotion>('GET', `${PROMOTIONS}/${enc(id)}`, caller) : unsigned;
});

export const staffPromotionApi = {
  create: (caller: CallerContext, input: PromotionInput) =>
    callApiExplained<AdminPromotion>('POST', PROMOTIONS, caller, input),
  update: (caller: CallerContext, id: string, input: PromotionInput) =>
    callApiExplained<AdminPromotion>('PATCH', `${PROMOTIONS}/${enc(id)}`, caller, input),
};
