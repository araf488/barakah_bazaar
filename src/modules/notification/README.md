# Notification module

**Status:** implemented for SMS (every status) and email (order received, confirmed, on the way,
delivered, cancelled, payment received, payment failed, money returned). Push has no adapter yet.

Order-driven messages, and the log of what was sent.

## Owned tables

- `notifications`

It also owns `users.preferred_language`, which is what a customer is _messaged_ in — not what
the storefront displays, which the app decides for itself.

## The rule everything here follows

**A notification never fails the thing that triggered it.** Every method returns rather than
throws, `OrderService` calls this module outside its transaction, and a customer whose SMS did
not send still has an order. If that guarantee ever needs to break, the sale is what survives.

## How a message gets out

1. `OrderService` finishes a placement or a transition and calls `notifyOrderStatus`. The SMS and the
   email are two rows, and neither waits for or depends on the other.
2. The row is written **first**, then the send is attempted. A send that crashes mid-flight
   leaves a `PENDING` row the sweep can find; recording only on success would lose it silently.
3. `NotificationRetryService` sweeps every five minutes for anything `FAILED` with attempts left, and
   for anything `PENDING` older than five minutes, and tries again. A younger `PENDING` row may still
   be in the hands of its first attempt, and sending it too would send it twice. **The recorded row is the queue** — BullMQ is optional and
   off by default, so a bare deployment with no Redis still retries a transient failure.
4. After three attempts a message becomes `ABANDONED` and stops costing work. A permanently
   bad number should not be retried forever on a metered gateway.

Variables are rebuilt from the order at retry time rather than stored, so a message that goes
out an hour late quotes the order as it is now.

## What is not stored

The rendered body. Bodies carry OTPs and delivery addresses; the template id plus the
reference is enough to reconstruct what was said without keeping a credential in the database.
The wire format withholds `recipient`, `attempts` and `last_error` as well — the customer knows
their own number, and attempt counts only invite support questions.

## Templates

`NOTIFICATION_TEMPLATES` holds a Bengali and an English body for every message, chosen by the
customer's `preferred_language`. `ORDER_STATUS_TEMPLATES` is a **total** map over `OrderStatus`
on purpose: adding a status should be a compile error here, not a status that silently
notifies nobody.

Bengali bodies are kept under 70 characters and a test enforces it. A Bengali SMS is UCS-2 —
70 characters per segment against 160 for Latin — so a chatty Bengali message silently costs
three times an English one.

The amount is formatted with `Money.format` in the default locale for both languages: the ৳
symbol is already there, and Latin digits render identically on every handset whereas Bengali
numerals depend on the phone's font. The words change by language; the number does not.

## Gateway

Bound to `NoopSmsGateway` by default, which logs the recipient and reports success without
sending. A fresh clone boots and the suite passes with no SMS account and no spend. The gateway
is bound **here** rather than imported from `AuthModule` so the two seams stay independent:
auth sends OTPs, this module sends order updates, and a deployment may well want a different
sender id or provider for each.

`PUSH` exists in the enum as a seam. It has no adapter, and a message on that channel is failed
rather than quietly treated as sent.

## Emails

`emails/` is the one layout every email uses, whichever module sends it. A builder gives words
(`EmailWords`) and a recipient; `renderEmail` makes the HTML and the plain text from the same blocks,
escapes everything, and adds the logo and the footer. Colours live in `email-brand.constants.ts` only.

- Bangla or English follows `users.preferred_language`; staff always get English.
- Nothing is loaded from the internet, so an email looks the same with images blocked.
- The footer holds no link, because a security notice may not carry one.
- No email asks for a reply: the shop's domain has no mailbox.

The account emails are built in `src/modules/auth/emails/`, the staff invitation in
`src/modules/admin/staff-invitation.email.ts`, and the order emails in `emails/`: `order-emails.ts` lists them,
`order-placed-emails.ts`, `order-delivery-emails.ts`, `order-trouble-emails.ts` and
`order-refund-emails.ts` hold the wording, `order-email-parts.ts` what they share.

### Order emails

`OrderEmailService` sends them. `ORDER_STATUS_EMAILS` is a total map over `OrderStatus`, as the SMS one
is; `null` means the status is told by SMS only. The rest are planned in
`docs/superpowers/plans/2026-12-30-brand-emails.md`.

- Only an address its owner has confirmed gets one. Nothing is recorded for the others.
- The send is not awaited: a slow mail server must not hold a checkout. The row is, so a send that is
  lost with the process is found by the sweep.
- An online order that is not paid yet is told so instead of "order received", with a link to its payment
  page, `/checkout/pay/<id>`. Opening that page starts no payment; its button does.
- The received and confirmed emails of a cash order offer the same page as a choice, while an online method is on
  and takes that amount.
- The payment received email goes out when a cash order that was already confirmed is paid online: its reader was
  told to keep cash ready. It has no SMS. An order paid while still `PLACED` gets the confirmed email instead.
- A promo code the order used is named on the discount line.
- An order without an account goes to the email given with it, in the language it was placed in. Nobody has
  confirmed that address, so the email carries no name, phone or street, and links to `/track-order`, which asks
  for the phone. No email given means SMS only.
- The delivered email links to the customer's reviews page, `/account/reviews`.
- The cancelled email says who ended the order (the customer, the shop, or the sweep when time ran out)
  and where the money is. It never repeats what staff or the customer typed. The sweep's own
  cancellations are told by SMS and email too.
- The payment failed email has no SMS and no order status. It goes out when an attempt closes as failed
  while an online order can still be paid, once for each order, and not when the customer cancelled the
  payment.
- The money returned email goes out when a refund is finished, never when it was only asked for, and has
  no SMS. Its row names the refund (`referenceType` is `Refund`, `referenceId` the ledger row), so two
  part refunds are two emails, each with its own amount. It goes by how that payment was made, not by
  the order's method, and tells the owner of an order still under way that it was not cancelled.
- An email the order has moved past is given up, not sent (`isOutdated`): after a mail outage nobody
  should read "on the way" about a parcel they already have. The email of the new status goes out instead.
- The text is built from the order at the moment of sending, and links to the order page, which asks
  for a sign-in. It repeats neither the phone number nor the customer's note.

## Known gap

`users.preferred_language` has no endpoint yet — every customer gets Bengali until the user
module's profile update is extended to expose it. That change belongs to the user module,
which is on hold.

## Conventions this module follows

The rules that apply to every module are in the repository README under **Conventions**:

1. Every public method wraps its body in `try`/`catch` and logs with the error object first.
2. Services return `ServiceResponse<T>`; only the controller turns that into an HTTP status.
3. Money is integer poysha (`BigInt`), formatted only at the edge.
4. Unit tests for every layer this module touches.
5. RLS is enabled and forced on `notifications`, with an owner-scoped SELECT policy and no
   client write privilege at all.
