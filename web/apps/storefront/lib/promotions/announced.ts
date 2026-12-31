import { serverApiBaseUrl } from '../api/config';
import { getJson } from '../api/http';

/** A promo code staff chose to show everyone: mirrors `AnnouncedPromotionDto` in the API. */
export interface AnnouncedPromotion {
  code: string;
  nameEn: string;
  nameBn: string | null;
  type: 'PERCENTAGE' | 'FIXED_AMOUNT' | 'FREE_DELIVERY';
  /** Whole percent for a percentage, integer poysha for a fixed amount. */
  value: number;
  minSubtotalPoysha: number;
  maxDiscountPoysha: number | null;
  /** ISO instant; `null` while no end is planned. */
  endsAt: string | null;
  /** How often one customer may use it; `null` for as often as they like. */
  perCustomerLimit: number | null;
}

const PROMOTIONS_PATH = '/promotions';

/** Short: a code that ended or ran out should not stay on show. Checkout always asks again. */
export const PROMOTIONS_REVALIDATE_SECONDS = 60;

/** The codes anyone may use now; none when they cannot be read, so the page still opens. */
export const fetchAnnouncedPromotions = async (): Promise<AnnouncedPromotion[]> => {
  try {
    return await getJson<AnnouncedPromotion[]>(`${serverApiBaseUrl()}${PROMOTIONS_PATH}`, {
      next: { revalidate: PROMOTIONS_REVALIDATE_SECONDS },
    });
  } catch (error) {
    console.error('Promo codes unavailable; the page leaves them out', error);
    return [];
  }
};
