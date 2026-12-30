import { ORDER_DETAIL_COPY, PAYMENT_METHOD_LABELS } from '../../../lib/admin/orders/copy';
import { approvePaymentAction } from '../../../lib/admin/payments/actions';
import type { Order } from '../../../lib/checkout/api';
import { ConfirmButton } from '../ConfirmAction';
import { NoticeArea } from '../stock/NoticeArea';

/**
 * Asks staff to look at a payment the provider warned about, and lets them release the order.
 * Shows nothing for any other order. The notice area stays when the panel goes, to say it is done.
 */
export function PaymentCheck({
  order,
}: {
  order: Pick<Order, 'id' | 'paymentHeld' | 'paymentMethod'>;
}) {
  return (
    <NoticeArea>
      {order.paymentHeld ? (
        <section
          aria-labelledby="payment-check-title"
          className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900"
        >
          <h2 id="payment-check-title" className="font-display text-xl font-semibold">
            {ORDER_DETAIL_COPY.checkTitle}
          </h2>
          <p>{ORDER_DETAIL_COPY.checkWhy}</p>
          <p>
            {ORDER_DETAIL_COPY.checkHow.replace(
              '{provider}',
              PAYMENT_METHOD_LABELS[order.paymentMethod],
            )}
          </p>
          <ConfirmButton
            button={ORDER_DETAIL_COPY.approve}
            pending={ORDER_DETAIL_COPY.approving}
            done={ORDER_DETAIL_COPY.approved}
            action={approvePaymentAction}
            fields={{ orderId: order.id }}
          />
        </section>
      ) : null}
    </NoticeArea>
  );
}
