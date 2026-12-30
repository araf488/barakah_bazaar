import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { AppConfigService } from '../../config';
import { Notification, NotificationChannel, OrderStatus } from '../../infra/prisma/prisma-client';
import {
  buildOrderLink,
  buildOrderPaymentLink,
  buildReviewsLink,
  emailLanguageOf,
} from '../auth/emails/email-links';
import { OrderForEmail, OrderRepository } from '../order/order.repository';
import { onlineInsteadOfCash } from '../payment/hosted-payment';
import { renderEmail } from './emails/email-renderer';
import {
  ORDER_EMAILS,
  ORDER_STATUS_EMAILS,
  OrderEmailTemplateId,
  isOrderEmail,
  isOutdated,
} from './emails/order-emails';
import {
  EmailOnlyTemplates,
  NotificationConstants,
  NotificationTokens,
} from './notification.constants';
import { NotificationRepository } from './notification.repository';
import { EmailSender } from './ports/email-sender.port';

/** The record an email is about, as its row keeps it. */
type EmailReference = Pick<Notification, 'referenceType' | 'referenceId'>;

const aboutOrder = (orderId: string): EmailReference => ({
  referenceType: NotificationConstants.OrderReference,
  referenceId: orderId,
});

/**
 * Order emails: the same rule as the SMS beside them, **a notification never fails the thing that
 * triggered it**, and the same queue, the recorded row.
 *
 * An email goes to the account, not to whoever receives the parcel, and only to an address its owner
 * has confirmed: an unconfirmed one may belong to a stranger, who would be sent a home address.
 */
@Injectable()
export class OrderEmailService {
  constructor(
    private readonly repository: NotificationRepository,
    private readonly orders: OrderRepository,
    @Inject(NotificationTokens.EmailSender) private readonly email: EmailSender,
    @Inject(ConfigService) private readonly config: AppConfigService,
    @InjectPinoLogger(OrderEmailService.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Records the email a status calls for, then sends it without keeping the caller waiting: a mail
   * server takes seconds, and the caller is a checkout. A send lost to a restart leaves its row
   * `PENDING` for the sweep.
   */
  async announce(status: OrderStatus, orderId: string, userId: string): Promise<void> {
    try {
      const templateId = ORDER_STATUS_EMAILS[status];
      if (templateId !== null) {
        await this.post(templateId, aboutOrder(orderId), userId);
      }
    } catch (error) {
      this.logger.error(
        { err: error, orderId, status },
        'Exception occurred in OrderEmailService.announce',
      );
    }
  }

  /**
   * Tells a customer that a try at paying failed, while the order can still be paid. Once for each
   * order: somebody trying card after card is on the payment page already.
   */
  async announcePaymentFailure(orderId: string): Promise<void> {
    try {
      const templateId = EmailOnlyTemplates.PaymentFailed;
      const order = await this.orders.findForEmail(orderId);
      if (!order || isOutdated(templateId, order)) {
        return;
      }

      const told = await this.repository.wasRecorded({
        channel: NotificationChannel.EMAIL,
        templateId,
        ...aboutOrder(orderId),
      });
      if (told === false) {
        await this.post(templateId, aboutOrder(orderId), order.userId);
      }
    } catch (error) {
      this.logger.error(
        { err: error, orderId },
        'Exception occurred in OrderEmailService.announcePaymentFailure',
      );
    }
  }

  /** Tells a customer that their cash order is paid online now, so the rider asks for nothing. */
  async announcePaymentReceived(orderId: string): Promise<void> {
    try {
      const templateId = EmailOnlyTemplates.PaymentReceived;
      const order = await this.orders.findForEmail(orderId);
      if (order && !isOutdated(templateId, order)) {
        await this.post(templateId, aboutOrder(orderId), order.userId);
      }
    } catch (error) {
      this.logger.error(
        { err: error, orderId },
        'Exception occurred in OrderEmailService.announcePaymentReceived',
      );
    }
  }

  /**
   * Tells a customer that one refund went back to them. The row names the refund, not the order, so
   * two part refunds are two emails, each with its own amount.
   */
  async announceRefund(refundId: string): Promise<void> {
    try {
      const reference = {
        referenceType: NotificationConstants.RefundReference,
        referenceId: refundId,
      };
      const order = await this.readOrder(reference);
      if (order && !isOutdated(EmailOnlyTemplates.MoneyReturned, order)) {
        await this.post(EmailOnlyTemplates.MoneyReturned, reference, order.userId);
      }
    } catch (error) {
      this.logger.error(
        { err: error, refundId },
        'Exception occurred in OrderEmailService.announceRefund',
      );
    }
  }

  /** One more attempt at a recorded email. Used by the sweep, which owns the retry policy. */
  async retry(notification: Notification): Promise<boolean> {
    try {
      const reader =
        notification.userId === null
          ? undefined
          : await this.repository.findEmailReader(notification.userId);

      return await this.deliver(notification, reader?.fullName ?? '');
    } catch (error) {
      this.logger.error(
        { err: error, notificationId: notification.id },
        'Exception occurred in OrderEmailService.retry',
      );
      return false;
    }
  }

  /** Records an email to a confirmed address, then sends it on its own. */
  private async post(
    templateId: OrderEmailTemplateId,
    reference: EmailReference,
    userId: string,
  ): Promise<void> {
    const reader = await this.repository.findEmailReader(userId);
    if (!reader?.email || reader.emailVerifiedAt === null) {
      this.logger.info(
        { ...reference, templateId },
        'Order email skipped: no confirmed address could be read',
      );
      return;
    }

    const notification = await this.repository.record({
      userId,
      channel: NotificationChannel.EMAIL,
      templateId,
      language: emailLanguageOf(reader),
      recipient: reader.email,
      ...reference,
    });

    if (notification) {
      void this.deliver(notification, reader.fullName ?? '');
    }
  }

  /** `undefined` means there is no such record; `null` means it could not be read. */
  private async readOrder({
    referenceType,
    referenceId,
  }: EmailReference): Promise<OrderForEmail | null | undefined> {
    if (referenceId === null) {
      return undefined;
    }
    return referenceType === NotificationConstants.RefundReference
      ? await this.orders.findForRefundEmail(referenceId)
      : await this.orders.findForEmail(referenceId);
  }

  /** Never rejects: nobody is waiting for the first attempt, so nobody could catch it. */
  private async deliver(notification: Notification, fullName: string): Promise<boolean> {
    try {
      const { templateId } = notification;

      if (!isOrderEmail(templateId) || notification.referenceId === null) {
        return await this.giveUp(notification, `Unknown email template ${templateId}`);
      }

      const order = await this.readOrder(notification);
      if (!order) {
        // Unreadable now, perhaps not at the next sweep.
        return false;
      }
      if (isOutdated(templateId, order)) {
        return await this.giveUp(notification, `Out of date: the order is ${order.status}`);
      }

      const { language, recipient } = notification;
      const page = {
        baseUrl: this.config.get('APP_PUBLIC_BASE_URL', { infer: true }),
        language,
        orderId: order.id,
      };
      const provider = this.config.get('PAYMENT_PROVIDER', { infer: true });
      const about = {
        order,
        payableOnline: onlineInsteadOfCash(order, provider) !== null,
        orderLink: buildOrderLink(page),
        paymentLink: buildOrderPaymentLink(page),
        reviewLink: buildReviewsLink(page),
      };

      return await this.settle(
        notification,
        await this.email.send(
          renderEmail(
            { to: recipient, language, fullName },
            ORDER_EMAILS[templateId](about, language),
          ),
        ),
      );
    } catch (error) {
      this.logger.error(
        { err: error, notificationId: notification.id },
        'Exception occurred in OrderEmailService.deliver',
      );
      return await this.settle(notification, false);
    }
  }

  /** No later attempt could do better, so all of them are used up at once. */
  private async giveUp(notification: Notification, reason: string): Promise<false> {
    await this.repository.markFailed(notification.id, NotificationConstants.MaxAttempts, reason);
    return false;
  }

  private async settle(notification: Notification, accepted: boolean): Promise<boolean> {
    if (accepted) {
      return await this.repository.markSent(notification.id);
    }

    await this.repository.markFailed(
      notification.id,
      notification.attempts,
      NotificationConstants.NotAccepted,
    );
    return false;
  }
}
