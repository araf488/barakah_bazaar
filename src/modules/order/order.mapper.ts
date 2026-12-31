import { Money } from '../../common/money/money';
import { GuestOrderDto } from './dto/guest-order.dto';
import { OrderDto, OrderItemDto } from './dto/order.dto';
import { CUSTOMER_CANCELLABLE } from './order.constants';
import { HOLDABLE_STATUSES, OrderWithDetail } from './order.repository';

/** The same orders as `PAYMENT_HELD`, on one already read. */
export const isPaymentHeld = (order: OrderWithDetail): boolean =>
  HOLDABLE_STATUSES.includes(order.status) && order.paymentHeldAt !== null;

const toItemDto = (item: OrderWithDetail['items'][number]): OrderItemDto => ({
  id: item.id,
  sku: item.sku,
  productNameEn: item.productNameEn,
  productNameBn: item.productNameBn,
  variantNameEn: item.variantNameEn,
  quantity: item.quantity,
  unitPricePoysha: Money.toJsonNumber(item.unitPricePoysha),
  lineTotalPoysha: Money.toJsonNumber(item.lineTotalPoysha),
  lineTotalFormatted: Money.format(item.lineTotalPoysha),
});

/** What both kinds of customer see of an order's money. */
const moneyOf = (
  order: OrderWithDetail,
): Pick<OrderDto, 'subtotalPoysha' | 'deliveryFeePoysha' | 'discountPoysha' | 'totalPoysha'> => ({
  subtotalPoysha: Money.toJsonNumber(order.subtotalPoysha),
  deliveryFeePoysha: Money.toJsonNumber(order.deliveryFeePoysha),
  discountPoysha: Money.toJsonNumber(order.discountPoysha),
  totalPoysha: Money.toJsonNumber(order.totalPoysha),
});

export const OrderMapper = {
  toDto(order: OrderWithDetail, withEvents: boolean): OrderDto {
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      paymentHeld: isPaymentHeld(order),
      isGuest: order.userId === null,
      guestEmail: order.guestEmail,
      recipientName: order.recipientName,
      phone: order.phone,
      division: order.division,
      district: order.district,
      unit: order.upazila,
      area: order.area,
      addressLine: order.addressLine,
      postCode: order.postCode,
      ...moneyOf(order),
      totalFormatted: Money.format(order.totalPoysha),
      customerNote: order.customerNote,
      placedAt: order.placedAt,
      deliveredAt: order.deliveredAt,
      items: order.items.map(toItemDto),
      ...(withEvents
        ? {
            events: order.events.map((event) => ({
              fromStatus: event.fromStatus,
              toStatus: event.toStatus,
              note: event.note,
              createdAt: event.createdAt,
            })),
          }
        : {}),
      canCancel: CUSTOMER_CANCELLABLE.includes(order.status),
    };
  },

  toGuestDto(order: OrderWithDetail): GuestOrderDto {
    return {
      orderNumber: order.orderNumber,
      status: order.status,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      paymentHeld: isPaymentHeld(order),
      district: order.district,
      unit: order.upazila,
      ...moneyOf(order),
      placedAt: order.placedAt,
      deliveredAt: order.deliveredAt,
      items: order.items.map(toItemDto),
      // An event that stays in one status is a payment arriving, not a step of the order.
      events: order.events
        .filter(({ fromStatus, toStatus }) => fromStatus !== toStatus)
        .map(({ toStatus, createdAt }) => ({ toStatus, createdAt })),
    };
  },
} as const;
