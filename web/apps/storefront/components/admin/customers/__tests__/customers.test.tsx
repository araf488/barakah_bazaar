import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  Customer,
  CustomerDetail,
  CustomerListQuery,
  CustomerOrder,
} from '../../../../lib/admin/customers/api';
import type { Loaded } from '../../../../lib/admin/orders/api';

vi.mock('../../../../lib/admin/customers/actions', () => ({
  createCustomerAction: vi.fn(),
  setAccountEnabledAction: vi.fn(),
}));
vi.mock('../../../../lib/admin/staff/actions', () => ({ changeRoleAction: vi.fn() }));

const actions = await import('../../../../lib/admin/customers/actions');
const { changeRoleAction } = await import('../../../../lib/admin/staff/actions');
const { CustomersView } = await import('../CustomersView');
const { CustomerView, NewCustomerView } = await import('../CustomerView');

const DONE = { status: 'done' as const, at: 1 };
const refused = (message: string) => ({ status: 'error' as const, message, at: 1 });

const customer = (over: Partial<CustomerDetail> = {}): CustomerDetail => ({
  id: 'c1',
  email: 'rahim@example.com',
  phone: '+8801712345678',
  fullName: 'Rahim Uddin',
  role: 'CUSTOMER',
  isActive: true,
  lastSeenAt: '2026-12-20T06:00:00.000Z',
  createdAt: '2026-11-19T06:00:00.000Z',
  emailVerified: true,
  twoStepOn: false,
  ...over,
});
const order = (over: Partial<CustomerOrder> = {}): CustomerOrder => ({
  orderNumber: 'BB-20261201-000042',
  status: 'DELIVERED',
  totalPoysha: 125_000,
  placedAt: '2026-12-01T06:00:00.000Z',
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('CustomersView', () => {
  const show = (
    items: Customer[],
    query: CustomerListQuery = { page: 1 },
    meta: { totalItems?: number; totalPages?: number; hasNextPage?: boolean } = {},
  ) =>
    render(
      <CustomersView
        query={query}
        result={{
          ok: true,
          data: {
            items,
            meta: {
              page: query.page,
              limit: 20,
              totalItems: items.length,
              totalPages: 1,
              hasNextPage: false,
              ...meta,
            },
          },
        }}
      />,
    );

  it('shows who each customer is and opens their page', () => {
    show([customer()]);

    const row = screen.getByRole('link', { name: /Rahim Uddin/ });
    expect(row).toHaveAttribute('href', '/admin/customers/c1');
    expect(row).toHaveTextContent('rahim@example.com');
    expect(row).toHaveTextContent('+8801712345678');
    expect(row).toHaveTextContent('Joined 19 Nov 2026');
    expect(row).not.toHaveTextContent('Disabled');
    expect(screen.getByText('1 customer')).toBeInTheDocument();
  });

  it('marks a disabled account and one without a name', () => {
    show([customer({ fullName: null, phone: null, isActive: false })]);

    const row = screen.getByRole('link', { name: /No name/ });
    expect(row).toHaveTextContent('Disabled');
    expect(row).toHaveTextContent('rahim@example.com');
  });

  it('keeps the state while searching, and the search while changing the state', () => {
    const { container } = show([customer()], { page: 2, filter: 'disabled', search: 'rahim' });

    expect(screen.getByLabelText('Search customers')).toHaveValue('rahim');
    expect(container.querySelector('input[name="show"]')).toHaveValue('disabled');
    expect(screen.getByRole('link', { name: 'Clear' })).toHaveAttribute(
      'href',
      '/admin/customers?show=disabled',
    );
    const filter = within(screen.getByRole('navigation', { name: 'Filter by account state' }));
    expect(filter.getByRole('link', { name: 'Disabled' })).toHaveAttribute('aria-current', 'page');
    expect(filter.getByRole('link', { name: 'Enabled' })).toHaveAttribute(
      'href',
      '/admin/customers?show=enabled&search=rahim',
    );
    expect(filter.getByRole('link', { name: 'All' })).toHaveAttribute(
      'href',
      '/admin/customers?search=rahim',
    );
  });

  it('pages through a long list, keeping the filters', () => {
    show(
      [customer()],
      { page: 2, search: 'a' },
      { totalItems: 45, totalPages: 3, hasNextPage: true },
    );

    expect(screen.getByRole('link', { name: 'Next page' })).toHaveAttribute(
      'href',
      '/admin/customers?search=a&page=3',
    );
    expect(screen.getByText('45 customers')).toBeInTheDocument();
  });

  it('tells no match from no customers, and a page past the end from both', () => {
    const { unmount } = show([]);
    expect(screen.getByText('No customers yet.')).toBeInTheDocument();
    unmount();

    const second = show([], { page: 1, search: 'x' });
    expect(screen.getByText('No customers match.')).toBeInTheDocument();
    second.unmount();

    show([], { page: 9 }, { totalItems: 3 });
    expect(screen.getByRole('link', { name: 'Go to the first page' })).toHaveAttribute(
      'href',
      '/admin/customers',
    );
  });

  it('offers to add one, even when the list could not be loaded', () => {
    render(<CustomersView query={{ page: 1 }} result={{ ok: false, status: 503 }} />);

    expect(screen.getByRole('alert')).toHaveTextContent('Customers could not be loaded just now.');
    expect(screen.getByRole('link', { name: 'Add a customer' })).toHaveAttribute(
      'href',
      '/admin/customers/new',
    );
  });
});

const view = (
  over: Partial<CustomerDetail> = {},
  props: {
    orders?: Loaded<CustomerOrder[]>;
    passwordEmail?: 'sent' | 'off';
    canOpenOrders?: boolean;
    canMakeStaff?: boolean;
    hasLeftStaff?: boolean;
  } = {},
) => (
  <CustomerView
    customer={customer(over)}
    orders={props.orders ?? { ok: true, data: [] }}
    passwordEmail={props.passwordEmail}
    canOpenOrders={props.canOpenOrders ?? false}
    canMakeStaff={props.canMakeStaff ?? false}
    hasLeftStaff={props.hasLeftStaff}
  />
);
const press = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};
const sentTo = (action: unknown) =>
  Object.fromEntries(
    vi.mocked(action as (...args: unknown[]) => unknown).mock.calls[0]![1] as FormData,
  );

describe('CustomerView', () => {
  it('says how to reach them', () => {
    render(view());

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Rahim Uddin');
    expect(screen.getByText('Enabled')).toBeInTheDocument();
    expect(screen.getByText('Confirmed')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '+8801712345678' })).toHaveAttribute(
      'href',
      'tel:+8801712345678',
    );
    expect(screen.getByText('19 Nov 2026')).toBeInTheDocument();
    expect(screen.getByText('20 Dec 2026')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('says what is missing', () => {
    render(view({ fullName: null, phone: null, emailVerified: false, lastSeenAt: null }));

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('No name');
    expect(screen.getByText('Not confirmed')).toBeInTheDocument();
    expect(screen.getByText('Sign-in may be refused until they confirm it.')).toBeInTheDocument();
    expect(screen.getByText('None confirmed')).toBeInTheDocument();
    expect(screen.getByText('No recent sign-in')).toBeInTheDocument();
  });

  it.each([
    [
      'sent',
      'Account made. An email with a link to choose a password is on its way to the customer.',
    ],
    [
      'off',
      'Account made, but no email was sent: email is turned off. The customer cannot sign in yet. Once email is on, they can use “Forgot password” to choose one.',
    ],
  ] as const)('says after making the account that the email is %s', (passwordEmail, text) => {
    render(view({}, { passwordEmail }));
    expect(screen.getByRole('status')).toHaveTextContent(text);
  });

  it('lists the orders, as links only for those who may open them', () => {
    const orders = { ok: true as const, data: [order(), order({ orderNumber: 'BB-2' })] };
    const { rerender } = render(view({}, { orders }));

    const panel = screen.getByRole('region', { name: 'Latest orders' });
    const [first] = within(panel).getAllByRole('listitem');
    expect(first).toHaveTextContent('BB-20261201-000042');
    expect(first).toHaveTextContent('Placed 1 Dec 2026');
    expect(first).toHaveTextContent('Delivered');
    expect(first).toHaveTextContent('৳1,250');
    expect(within(panel).queryByRole('link')).not.toBeInTheDocument();

    rerender(view({}, { orders, canOpenOrders: true }));
    expect(within(panel).getByRole('link', { name: 'BB-20261201-000042' })).toHaveAttribute(
      'href',
      '/admin/orders?search=BB-20261201-000042',
    );
  });

  it('keeps the account usable when the orders could not be loaded', () => {
    render(view({}, { orders: { ok: false, status: 503 } }));

    expect(screen.getByRole('alert')).toHaveTextContent('The orders could not be loaded just now.');
    expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/admin/customers/c1',
    );
    expect(screen.getByRole('button', { name: 'Disable account' })).toBeInTheDocument();
  });
});

describe('disabling and enabling', () => {
  it('asks first, naming the customer, and gives the focus back when it is kept', async () => {
    render(view());

    await press('Disable account');

    const question = screen.getByRole('group', { name: 'Disable the account of Rahim Uddin?' });
    expect(question).toHaveFocus();
    expect(question).toHaveTextContent(
      'They are signed out everywhere at once and cannot sign in until it is enabled again.',
    );
    expect(actions.setAccountEnabledAction).not.toHaveBeenCalled();

    await press('Keep it enabled');
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Disable account' })).toHaveFocus();
    expect(actions.setAccountEnabledAction).not.toHaveBeenCalled();
  });

  it('disables once confirmed, and says so when the page comes back disabled', async () => {
    vi.mocked(actions.setAccountEnabledAction).mockResolvedValue(DONE);
    const { rerender } = render(view());

    await press('Disable account');
    await press('Yes, disable it');
    rerender(view({ isActive: false }));

    expect(sentTo(actions.setAccountEnabledAction)).toEqual({ id: 'c1', enabled: 'false' });
    const said = screen.getByRole('status');
    expect(said).toHaveTextContent('The account of Rahim Uddin is disabled.');
    expect(said).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Enable account' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Disable account' })).not.toBeInTheDocument();
  });

  it('enables in one press, naming an account without a name by its email', async () => {
    vi.mocked(actions.setAccountEnabledAction).mockResolvedValue(DONE);
    render(view({ isActive: false, fullName: null }));

    await press('Enable account');

    expect(sentTo(actions.setAccountEnabledAction)).toEqual({ id: 'c1', enabled: 'true' });
    expect(screen.getByRole('status')).toHaveTextContent(
      'The account of rahim@example.com is enabled.',
    );
  });

  it('keeps the question open with the reason when it is refused', async () => {
    vi.mocked(actions.setAccountEnabledAction).mockResolvedValue(
      refused('Your role cannot do this.'),
    );
    render(view());

    await press('Disable account');
    await press('Yes, disable it');

    expect(screen.getByRole('alert')).toHaveTextContent('Your role cannot do this.');
    expect(screen.getByRole('button', { name: 'Yes, disable it' })).toBeEnabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('giving a customer a staff role', () => {
  const choose = (role: string) =>
    fireEvent.change(screen.getByLabelText('New role'), { target: { value: role } });

  it('is for super admins, and not for an account that is off', () => {
    const { rerender } = render(view());
    expect(screen.queryByRole('heading', { name: 'Make this person staff' })).toBeNull();

    rerender(view({ isActive: false }, { canMakeStaff: true }));
    expect(screen.queryByRole('heading', { name: 'Make this person staff' })).toBeNull();

    rerender(view({}, { canMakeStaff: true }));
    expect(screen.getByRole('heading', { name: 'Make this person staff' })).toBeInTheDocument();
  });

  it('sends the chosen role once confirmed', async () => {
    vi.mocked(changeRoleAction).mockResolvedValue(DONE);
    render(view({}, { canMakeStaff: true }));
    expect(screen.queryByRole('option', { name: 'Customer (no staff access)' })).toBeNull();

    choose('SUPPORT');
    expect(screen.getByText('Can open: Customers.')).toBeInTheDocument();
    await press('Change role');

    const question = screen.getByRole('group', { name: 'Give Rahim Uddin the role Support?' });
    expect(question).not.toHaveTextContent('email is not confirmed');
    await press('Yes, change it');
    expect(sentTo(changeRoleAction)).toEqual({ id: 'c1', from: 'CUSTOMER', role: 'SUPPORT' });
  });

  it('warns first when nobody has proved the email is theirs', async () => {
    render(view({ emailVerified: false }, { canMakeStaff: true }));

    choose('OPS');
    await press('Change role');

    expect(screen.getByRole('group')).toHaveTextContent(
      'Their email is not confirmed, so somebody else may have signed up with it. Check with the person first.',
    );
  });

  it('says on arrival that somebody is no longer staff', () => {
    render(view({}, { hasLeftStaff: true }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Rahim Uddin is no longer staff, and is signed out everywhere.',
    );
  });
});

describe('NewCustomerView', () => {
  it('sends the three fields, in Bangla unless changed, and keeps them when refused', async () => {
    vi.mocked(actions.createCustomerAction).mockResolvedValue(
      refused('An account already exists for that email address.'),
    );
    render(<NewCustomerView />);
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Aisha Rahman' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'aisha@example.com' } });

    await press('Add customer');

    expect(sentTo(actions.createCustomerAction)).toEqual({
      fullName: 'Aisha Rahman',
      email: 'aisha@example.com',
      language: 'BN',
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'An account already exists for that email address.',
    );
    expect(screen.getByLabelText('Email')).toHaveValue('aisha@example.com');
    expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'email');
  });

  it('never asks staff for a password', () => {
    const { container } = render(<NewCustomerView />);
    expect(container.querySelector('input[type="password"]')).toBeNull();
  });
});
