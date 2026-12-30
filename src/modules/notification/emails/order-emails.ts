import { Language, OrderStatus } from '../../../infra/prisma/prisma-client';
import type { OrderForEmail } from '../../order/order.repository';
import { EmailOnlyTemplates, NotificationTemplates } from '../notification.constants';
import { EmailWords } from './email-content';
import { DELIVERED, ON_THE_WAY } from './order-delivery-emails';
import { OrderEmailInput, awaitsPayment, isCash, isPaid, withOrder } from './order-email-parts';
import { AWAITING_PAYMENT, CONFIRMED, PAYMENT_RECEIVED, RECEIVED } from './order-placed-emails';
import { MONEY_RETURNED } from './order-refund-emails';
import { CANCELLED, PAYMENT_FAILED } from './order-trouble-emails';

type OrderEmailBuilder = (input: OrderEmailInput, language: Language) => EmailWords;

/** The order emails there are, by the template id their notification row keeps. */
export const ORDER_EMAILS = {
  [NotificationTemplates.OrderPlaced]: (input, language) =>
    withOrder(
      input,
      language,
      (awaitsPayment(input.order) ? AWAITING_PAYMENT : RECEIVED)[language](input),
    ),
  [NotificationTemplates.OrderConfirmed]: (input, language) =>
    withOrder(input, language, CONFIRMED[language](input)),
  [NotificationTemplates.OrderDispatched]: (input, language) =>
    withOrder(input, language, ON_THE_WAY[language](input)),
  [NotificationTemplates.OrderDelivered]: (input, language) =>
    withOrder(input, language, DELIVERED[language](input)),
  [NotificationTemplates.OrderCancelled]: (input, language) =>
    withOrder(input, language, CANCELLED[language](input)),
  [EmailOnlyTemplates.PaymentFailed]: (input, language) =>
    withOrder(input, language, PAYMENT_FAILED[language](input)),
  [EmailOnlyTemplates.PaymentReceived]: (input, language) =>
    withOrder(input, language, PAYMENT_RECEIVED[language](input)),
  [EmailOnlyTemplates.MoneyReturned]: (input, language) =>
    withOrder(input, language, MONEY_RETURNED[language](input)),
} as const satisfies Readonly<Record<string, OrderEmailBuilder>>;

export type OrderEmailTemplateId = keyof typeof ORDER_EMAILS;

export const isOrderEmail = (templateId: string): templateId is OrderEmailTemplateId =>
  Object.hasOwn(ORDER_EMAILS, templateId);

/**
 * Which email announces each status. A total map, like the SMS one, so a new status has to be decided
 * here; `null` means the customer hears of it by SMS only. `REFUNDED` is staff closing the order, which
 * may be before or after its money goes back, so the money has an email of its own.
 */
export const ORDER_STATUS_EMAILS: Readonly<Record<OrderStatus, OrderEmailTemplateId | null>> = {
  [OrderStatus.PLACED]: NotificationTemplates.OrderPlaced,
  [OrderStatus.CONFIRMED]: NotificationTemplates.OrderConfirmed,
  [OrderStatus.PICKING]: null,
  [OrderStatus.DISPATCHED]: NotificationTemplates.OrderDispatched,
  [OrderStatus.DELIVERED]: NotificationTemplates.OrderDelivered,
  [OrderStatus.CANCELLED]: NotificationTemplates.OrderCancelled,
  [OrderStatus.REFUNDED]: null,
};

const whileIn =
  (...statuses: readonly OrderStatus[]) =>
  (order: OrderForEmail): boolean =>
    statuses.includes(order.status);

/** When each email still tells the truth. */
const TRUE_WHILE: Readonly<Record<OrderEmailTemplateId, (order: OrderForEmail) => boolean>> = {
  [NotificationTemplates.OrderPlaced]: whileIn(OrderStatus.PLACED),
  [NotificationTemplates.OrderConfirmed]: whileIn(OrderStatus.CONFIRMED, OrderStatus.PICKING),
  [NotificationTemplates.OrderDispatched]: whileIn(OrderStatus.DISPATCHED),
  [NotificationTemplates.OrderDelivered]: whileIn(OrderStatus.DELIVERED),
  [NotificationTemplates.OrderCancelled]: whileIn(OrderStatus.CANCELLED),
  [EmailOnlyTemplates.PaymentFailed]: awaitsPayment,
  // Useful until the door is reached: it says that no cash is needed there.
  [EmailOnlyTemplates.PaymentReceived]: (order) =>
    !isCash(order) &&
    isPaid(order) &&
    whileIn(OrderStatus.CONFIRMED, OrderStatus.PICKING, OrderStatus.DISPATCHED)(order),
  // Money that went back stays back, whatever becomes of the order.
  [EmailOnlyTemplates.MoneyReturned]: (order) => order.payments.length > 0,
};

/**
 * Whether the order has moved past what an email says. A retry may come many minutes late, and "on the
 * way" after the parcel arrived, or "confirmed" after a cancellation, is worse than no email.
 */
export const isOutdated = (templateId: OrderEmailTemplateId, order: OrderForEmail): boolean =>
  !TRUE_WHILE[templateId](order);
