import { Money } from '../../common/money/money';
import { DeliveryZone } from '../../infra/prisma/prisma-client';
import { DeliveryRateDto, DeliveryZoneDto } from './dto/delivery.dto';
import { SlotOccurrenceDto } from './dto/slot.dto';
import { ZoneWithRules } from './delivery.repository';
import { SlotOccurrence, toDateKey } from './slot-availability';

export const DeliveryMapper = {
  /** Only what a shopper needs: no id, no rules, no switches. */
  toRateDto(zone: DeliveryZone): DeliveryRateDto {
    return {
      nameEn: zone.nameEn,
      nameBn: zone.nameBn,
      feePoysha: Money.toJsonNumber(zone.feePoysha),
      freeAbovePoysha:
        zone.freeAbovePoysha === null ? null : Money.toJsonNumber(zone.freeAbovePoysha),
    };
  },

  toOccurrenceDto(occurrence: SlotOccurrence): SlotOccurrenceDto {
    return {
      slotId: occurrence.slotId,
      date: toDateKey(occurrence.date),
      startMinute: occurrence.startMinute,
      endMinute: occurrence.endMinute,
      remaining: occurrence.remaining,
      supportsPerishable: occurrence.supportsPerishable,
    };
  },

  toZoneDto(zone: ZoneWithRules): DeliveryZoneDto {
    return {
      id: zone.id,
      nameEn: zone.nameEn,
      nameBn: zone.nameBn,
      feePoysha: Money.toJsonNumber(zone.feePoysha),
      freeAbovePoysha:
        zone.freeAbovePoysha === null ? null : Money.toJsonNumber(zone.freeAbovePoysha),
      isDefault: zone.isDefault,
      isActive: zone.isActive,
      sortOrder: zone.sortOrder,
      rules: zone.rules.map((rule) => ({
        division: rule.division,
        district: rule.district,
        unit: rule.unit,
      })),
    };
  },
} as const;
