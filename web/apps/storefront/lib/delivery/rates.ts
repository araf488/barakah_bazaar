import { serverApiBaseUrl } from '../api/config';
import { getJson } from '../api/http';

/** What delivery costs in one zone: mirrors `DeliveryRateDto` in the API. */
export interface DeliveryRate {
  nameEn: string;
  nameBn: string | null;
  /** Integer poysha. */
  feePoysha: number;
  /** The basket value from which delivery is free there; `null` when it never is. */
  freeAbovePoysha: number | null;
}

const RATES_PATH = '/delivery/rates';

/** Staff rarely change a fee; checkout always asks for the real one. */
export const DELIVERY_RATES_REVALIDATE_SECONDS = 300;

/**
 * Every zone's fee, for a shopper who has not given an address. Empty when it cannot be read: a
 * product page then says nothing about the cost rather than something wrong.
 */
export const fetchDeliveryRates = async (): Promise<DeliveryRate[]> => {
  try {
    return await getJson<DeliveryRate[]>(`${serverApiBaseUrl()}${RATES_PATH}`, {
      next: { revalidate: DELIVERY_RATES_REVALIDATE_SECONDS },
    });
  } catch (error) {
    console.error('Delivery rates unavailable; the product page leaves the cost out', error);
    return [];
  }
};

/** The lowest fee, and whether it depends on the area; `null` when there is no fee to name. */
export const feeRange = (rates: DeliveryRate[]): { lowest: number; varies: boolean } | null => {
  const fees = rates.map((rate) => rate.feePoysha);
  if (fees.length === 0) {
    return null;
  }
  const lowest = Math.min(...fees);
  return { lowest, varies: lowest !== Math.max(...fees) };
};
