import type { OrderNotificationContext } from '../notification/notification.service';
import type { OrderWithDetail } from './order.repository';

/** What a message about an order needs to know. */
export const announcementOf = (order: OrderWithDetail): OrderNotificationContext => ({
  userId: order.userId,
  guestEmail: order.guestEmail,
  guestLanguage: order.guestLanguage,
  // The phone snapshotted onto the order, not the account's: the customer chose who receives this
  // delivery, and that is who should hear about it.
  phone: order.phone,
  orderId: order.id,
  orderNumber: order.orderNumber,
  recipientName: order.recipientName,
  totalPoysha: order.totalPoysha,
});
