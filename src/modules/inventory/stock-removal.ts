import { HttpStatus } from '@nestjs/common';
import { formatMessage } from '../../common/constants/error-messages.constants';
import { ServiceResponse, serviceFail } from '../../common/types/service-response';
import { InventoryMessages } from './inventory.constants';
import { StockLevels } from './sellable-stock';

/** Why stock could not be taken off a line. Nothing was written. */
export type RemovalRefusal =
  | { readonly kind: 'no-line' }
  | { readonly kind: 'not-enough'; readonly onHand: number; readonly reserved: number };

/**
 * Whether `units` may come off the shelf, judged on levels read under the stock row's lock.
 *
 * Reserved units are physically there, which is exactly why a correction would otherwise take
 * them from an order that is waiting for them. A `units` of zero or less removes nothing.
 */
export const refuseRemoval = (
  levels: StockLevels | undefined,
  units: number,
): RemovalRefusal | null => {
  if (levels === undefined) {
    return { kind: 'no-line' };
  }

  const { onHand, reserved } = levels;
  return units > 0 && units > onHand - reserved ? { kind: 'not-enough', onHand, reserved } : null;
};

/** The refusal in words, naming the numbers staff can check on the shelf. */
export const removalRefused = (refusal: RemovalRefusal, units: number): ServiceResponse<never> => {
  if (refusal.kind === 'no-line') {
    return serviceFail(HttpStatus.NOT_FOUND, InventoryMessages.NoStockLine);
  }

  const { onHand, reserved } = refusal;
  const message =
    units > onHand
      ? formatMessage(InventoryMessages.InsufficientStockTemplate, String(onHand))
      : formatMessage(InventoryMessages.ReservedStockTemplate, String(reserved), String(onHand));

  return serviceFail(HttpStatus.CONFLICT, message);
};
