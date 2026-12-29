import { setAccountEnabledAction } from '../../../lib/admin/customers/actions';
import type { CustomerDetail, CustomerOrder } from '../../../lib/admin/customers/api';
import {
  CUSTOMER_COPY,
  CUSTOMERS_COPY,
  DISABLE_COPY,
  ENABLE_COPY,
  NEW_CUSTOMER_COPY,
  PASSWORD_EMAIL_COPY,
} from '../../../lib/admin/customers/copy';
import {
  customerPath,
  CUSTOMERS_PATH,
  type PasswordEmail,
} from '../../../lib/admin/customers/query';
import type { Loaded } from '../../../lib/admin/orders/api';
import { fill } from '../../../lib/admin/plural';
import { MEMBER_COPY, nameOf } from '../../../lib/admin/staff/copy';
import { formatOrderDate } from '../../../lib/orders/format';
import {
  AccountHeading,
  ArrivalNotice,
  BackLink,
  EmailFact,
  Fact,
  Facts,
  PhoneFact,
} from '../AccountParts';
import { ConfirmAction } from '../ConfirmAction';
import { RoleForm } from '../staff/RoleForm';
import { NoticeArea } from '../stock/NoticeArea';
import { CustomerForm } from './CustomerForm';
import { CustomerOrders } from './CustomerOrders';

const LOCALE = 'en';
const PAGE = 'mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 lg:px-8';

function Details({ customer }: { customer: CustomerDetail }) {
  const { email, emailVerified, phone, createdAt, lastSeenAt } = customer;
  return (
    <Facts id="customer-details" heading={CUSTOMER_COPY.detailsHeading}>
      <Fact label={CUSTOMER_COPY.email}>
        <EmailFact email={email} isVerified={emailVerified} hint={CUSTOMER_COPY.emailHint} />
      </Fact>
      <Fact label={CUSTOMER_COPY.phone}>
        <PhoneFact phone={phone} none={CUSTOMER_COPY.noPhone} />
      </Fact>
      <Fact label={CUSTOMER_COPY.joined}>{formatOrderDate(createdAt, LOCALE)}</Fact>
      <Fact label={CUSTOMER_COPY.lastSeen}>
        {lastSeenAt ? formatOrderDate(lastSeenAt, LOCALE) : CUSTOMER_COPY.notSeen}
      </Fact>
    </Facts>
  );
}

/** Disables the account, or enables it again. */
function AccountState({ customer }: { customer: CustomerDetail }) {
  const { id, isActive } = customer;
  const name = nameOf(customer);
  if (!isActive) {
    return (
      <ConfirmAction
        key="enable"
        {...ENABLE_COPY}
        done={fill(ENABLE_COPY.done, { name })}
        action={setAccountEnabledAction}
        fields={{ id, enabled: 'true' }}
      />
    );
  }
  return (
    <ConfirmAction
      key="disable"
      {...DISABLE_COPY}
      confirm={{
        ...DISABLE_COPY.confirm,
        question: fill(DISABLE_COPY.confirm.question, { name }),
      }}
      done={fill(DISABLE_COPY.done, { name })}
      action={setAccountEnabledAction}
      fields={{ id, enabled: 'false' }}
    />
  );
}

/** One customer: how to reach them, their latest orders, and turning the account off or on. */
export function CustomerView({
  customer,
  orders,
  passwordEmail,
  hasLeftStaff = false,
  canOpenOrders,
  canMakeStaff,
}: {
  customer: CustomerDetail;
  orders: Loaded<CustomerOrder[]>;
  /** Set on the page an account just made opens on. */
  passwordEmail?: PasswordEmail | undefined;
  /** Set on the page of someone whose staff access was just taken away. */
  hasLeftStaff?: boolean | undefined;
  canOpenOrders: boolean;
  canMakeStaff: boolean;
}) {
  const { id, isActive } = customer;
  return (
    <div className={PAGE}>
      <div className="space-y-3">
        <BackLink href={CUSTOMERS_PATH} label={CUSTOMER_COPY.back} />
        <AccountHeading name={customer.fullName ?? CUSTOMERS_COPY.noName} isActive={isActive} />
      </div>
      {passwordEmail ? (
        <ArrivalNotice tone={passwordEmail === 'sent' ? 'good' : 'warning'}>
          {PASSWORD_EMAIL_COPY[passwordEmail]}
        </ArrivalNotice>
      ) : null}
      {hasLeftStaff ? (
        <ArrivalNotice tone="good">
          {fill(MEMBER_COPY.madeCustomer, { name: nameOf(customer) })}
        </ArrivalNotice>
      ) : null}
      <Details customer={customer} />
      <CustomerOrders result={orders} retryHref={customerPath(id)} isLinked={canOpenOrders} />
      <div className="space-y-4">
        <NoticeArea>
          {canMakeStaff && isActive ? <RoleForm account={customer} /> : null}
          <AccountState customer={customer} />
        </NoticeArea>
      </div>
    </div>
  );
}

/** A blank customer form. */
export function NewCustomerView() {
  return (
    <div className={PAGE}>
      <div className="space-y-3">
        <BackLink href={CUSTOMERS_PATH} label={CUSTOMER_COPY.back} />
        <h1 className="font-display text-3xl font-semibold text-ink">{NEW_CUSTOMER_COPY.title}</h1>
        <p className="text-sm text-subtle">{NEW_CUSTOMER_COPY.intro}</p>
      </div>
      <CustomerForm />
    </div>
  );
}
