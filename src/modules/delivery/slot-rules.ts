import { HttpStatus } from '@nestjs/common';
import { formatMessage } from '../../common/constants/error-messages.constants';
import { ServiceResponse, serviceFail } from '../../common/types/service-response';
import { OrderStatus, Prisma } from '../../infra/prisma/prisma-client';
import { DeliveryMessages } from './delivery.constants';

/** What an order was promised when its window was chosen. */
export interface SlotPromise {
  readonly warehouseId: string;
  readonly startMinute: number;
  readonly endMinute: number;
  readonly daysOfWeek: readonly number[];
  readonly supportsPerishable: boolean;
}

/** An order still to be delivered, whatever its date: a late one was promised its window too. */
export const OPEN_ORDER = {
  status: { notIn: [OrderStatus.DELIVERED, OrderStatus.CANCELLED, OrderStatus.REFUNDED] },
} satisfies Prisma.OrderWhereInput;

/**
 * Why a window could never be delivered or booked, or null when it can.
 *
 * The database enforces most of this too, but a 400 naming the problem beats a constraint
 * violation the operator cannot read.
 */
export const refuseIncoherentSlot = (slot: {
  readonly startMinute: number;
  readonly endMinute: number;
  readonly cutoffMinutes: number;
}): ServiceResponse<never> | null => {
  if (slot.endMinute <= slot.startMinute) {
    return serviceFail(HttpStatus.BAD_REQUEST, DeliveryMessages.SlotWindowInverted);
  }

  // A cutoff longer than the window's own start means orders close before the previous day
  // ends, which is a same-day window nobody can ever book.
  return slot.cutoffMinutes > slot.startMinute
    ? serviceFail(HttpStatus.BAD_REQUEST, DeliveryMessages.SlotCutoffTooEarly)
    : null;
};

/**
 * Why a window's promise may not change, or null when it may.
 *
 * An order keeps only its slot's id, so moving the slot moves what its customer was told. Cold
 * transport may be added but not taken away: a chilled basket may already be booked on the van.
 */
export const refuseBrokenPromise = (
  current: SlotPromise,
  next: SlotPromise,
  openOrders: number,
): ServiceResponse<never> | null => {
  if (openOrders === 0 || keepsPromise(current, next)) {
    return null;
  }

  return serviceFail(
    HttpStatus.CONFLICT,
    formatMessage(DeliveryMessages.SlotHasOrdersTemplate, String(openOrders)),
  );
};

const keepsPromise = (current: SlotPromise, next: SlotPromise): boolean =>
  current.warehouseId === next.warehouseId &&
  current.startMinute === next.startMinute &&
  current.endMinute === next.endMinute &&
  sameDays(current.daysOfWeek, next.daysOfWeek) &&
  (next.supportsPerishable || !current.supportsPerishable);

/** The order the days are listed in means nothing. */
const sameDays = (one: readonly number[], other: readonly number[]): boolean =>
  one.length === other.length && one.every((day) => other.includes(day));
