import { HttpStatus } from '@nestjs/common';
import { ServiceResponse, serviceFail } from '../../common/types/service-response';
import { DeliveryMessages } from './delivery.constants';

/** The two facts about a zone that decide whether an unmatched address can still be priced. */
export interface DefaultState {
  readonly isDefault: boolean;
  readonly isActive: boolean;
}

/** One place a zone claims: a division, a district in it, or a unit in that. */
export interface RuleSpec {
  division: string;
  district: string | null;
  unit: string | null;
}

/**
 * Why an edit may not leave the shop without an active default zone, or null when it does not.
 *
 * Checkout refuses an address no zone covers, so losing the default stops every sale to one. It is
 * moved by marking another zone, never by clearing this one.
 */
export const refuseLosingDefault = (
  current: DefaultState,
  next: DefaultState,
): ServiceResponse<never> | null => {
  if (current.isDefault && !next.isDefault) {
    return serviceFail(HttpStatus.CONFLICT, DeliveryMessages.DefaultZoneNeeded);
  }

  return next.isDefault && !next.isActive
    ? serviceFail(HttpStatus.CONFLICT, DeliveryMessages.DefaultZoneMustBeOn)
    : null;
};

/** Why a set of rules cannot be read as places, or null when it can. */
export const refuseMalformedRules = (rules: readonly RuleSpec[]): ServiceResponse<never> | null => {
  if (rules.some((rule) => rule.unit && !rule.district)) {
    return serviceFail(HttpStatus.BAD_REQUEST, DeliveryMessages.UnitNeedsDistrict);
  }

  const places = new Set(rules.map(placeKey));

  return places.size < rules.length
    ? serviceFail(HttpStatus.BAD_REQUEST, DeliveryMessages.PlaceNamedTwice)
    : null;
};

const placeKey = (rule: RuleSpec): string =>
  JSON.stringify([rule.division, rule.district, rule.unit]);
