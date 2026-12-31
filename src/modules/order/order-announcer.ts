import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { NotificationService } from '../notification/notification.service';
import { announcementOf } from './order-announcement';
import { OrderWithDetail } from './order.repository';

/** Tells customers where their order got to. */
@Injectable()
export class OrderAnnouncer {
  constructor(
    private readonly notifications: NotificationService,
    @InjectPinoLogger(OrderAnnouncer.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Never throws and never reports failure upward: the status change has already committed,
   * and an order that moved but could not be announced is a message to retry, not a
   * transition to undo. NotificationService records the attempt and its sweep retries it.
   */
  async announce(order: OrderWithDetail): Promise<void> {
    try {
      await this.notifications.notifyOrderStatus(order.status, announcementOf(order));
    } catch (error) {
      // The catch that makes the guarantee real. NotificationService already swallows its own
      // failures, but without this anything thrown here would turn into a 500 for an order that
      // has already committed and taken the customer's stock.
      this.logger.error(
        { err: error, orderId: order.id, status: order.status },
        'Order committed but could not be announced',
      );
    }
  }
}
