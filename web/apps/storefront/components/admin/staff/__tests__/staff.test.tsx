import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  StaffListQuery,
  StaffMember,
  StaffMemberDetail,
} from '../../../../lib/admin/staff/api';

vi.mock('../../../../lib/admin/staff/actions', () => ({
  changeRoleAction: vi.fn(),
  signOutStaffAction: vi.fn(),
  resetTwoStepAction: vi.fn(),
}));
vi.mock('../../../../lib/admin/customers/actions', () => ({ setAccountEnabledAction: vi.fn() }));

const actions = await import('../../../../lib/admin/staff/actions');
const { setAccountEnabledAction } = await import('../../../../lib/admin/customers/actions');
const { StaffView } = await import('../StaffView');
const { StaffMemberView } = await import('../StaffMemberView');

const DONE = { status: 'done' as const, at: 1 };

const member = (over: Partial<StaffMemberDetail> = {}): StaffMemberDetail => ({
  id: 'u1',
  email: 'nadia@example.com',
  phone: null,
  fullName: 'Nadia Islam',
  role: 'OPS',
  isActive: true,
  lastSeenAt: '2026-12-28T06:00:00.000Z',
  createdAt: '2026-11-19T06:00:00.000Z',
  emailVerified: true,
  twoStepOn: true,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('StaffView', () => {
  const show = (
    items: StaffMember[],
    query: StaffListQuery = { page: 1 },
    meta: { totalItems?: number; totalPages?: number; hasNextPage?: boolean } = {},
  ) =>
    render(
      <StaffView
        query={query}
        selfId="me"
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

  it('shows who each person is and what they do, and opens their page', () => {
    show([member()]);

    const row = screen.getByRole('link', { name: /Nadia Islam/ });
    expect(row).toHaveAttribute('href', '/admin/staff/u1');
    expect(row).toHaveTextContent('nadia@example.com');
    expect(row).toHaveTextContent('Operations');
    expect(row).not.toHaveTextContent('Disabled');
    expect(row).not.toHaveTextContent('You');
    expect(screen.getByText('1 person')).toBeInTheDocument();
  });

  it('marks your own account and a disabled one, and names a nameless one once', () => {
    show([member({ id: 'me' }), member({ id: 'u2', fullName: null, isActive: false })]);

    const [mine, disabled] = within(screen.getAllByRole('list').at(-1)!).getAllByRole('listitem');
    expect(within(mine!).getByText('You')).toBeInTheDocument();
    expect(within(disabled!).getByText('Disabled')).toBeInTheDocument();
    expect(within(disabled!).getAllByText('nadia@example.com')).toHaveLength(1);
  });

  it('keeps the role while searching, and the search while changing the role', () => {
    const { container } = show([member()], { page: 2, role: 'OPS', search: 'nadia' });

    expect(screen.getByLabelText('Search staff')).toHaveValue('nadia');
    expect(container.querySelector('input[name="role"]')).toHaveValue('OPS');
    expect(screen.getByRole('link', { name: 'Clear' })).toHaveAttribute(
      'href',
      '/admin/staff?role=OPS',
    );
    const filter = within(screen.getByRole('navigation', { name: 'Filter by role' }));
    expect(filter.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'All',
      'Super admin',
      'Operations',
      'Warehouse',
      'Marketing',
      'Support',
    ]);
    expect(filter.getByRole('link', { name: 'Operations' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(filter.getByRole('link', { name: 'Support' })).toHaveAttribute(
      'href',
      '/admin/staff?role=SUPPORT&search=nadia',
    );
  });

  it('pages through a long list, keeping the filters', () => {
    show(
      [member()],
      { page: 1, role: 'OPS' },
      { totalItems: 25, totalPages: 2, hasNextPage: true },
    );
    expect(screen.getByRole('link', { name: 'Next page' })).toHaveAttribute(
      'href',
      '/admin/staff?role=OPS&page=2',
    );
  });

  it('says when nobody matches, and when the page is past the end', () => {
    const { unmount } = show([], { page: 1, search: 'x' });
    expect(screen.getByText('No staff match.')).toBeInTheDocument();
    unmount();

    show([], { page: 9 }, { totalItems: 3 });
    expect(screen.getByRole('link', { name: 'Go to the first page' })).toHaveAttribute(
      'href',
      '/admin/staff',
    );
  });

  it('leads to the invitations, even when the list could not be loaded', () => {
    render(<StaffView query={{ page: 1 }} selfId="me" result={{ ok: false, status: 503 }} />);

    expect(screen.getByRole('alert')).toHaveTextContent('Staff could not be loaded just now.');
    expect(screen.getByRole('link', { name: 'Invite someone' })).toHaveAttribute(
      'href',
      '/admin/staff/invitations',
    );
    const tabs = within(screen.getByRole('navigation', { name: 'Staff pages' }));
    expect(tabs.getByRole('link', { name: 'Staff' })).toHaveAttribute('aria-current', 'page');
    expect(tabs.getByRole('link', { name: 'Invitations' })).not.toHaveAttribute('aria-current');
  });
});

const view = (
  over: Partial<StaffMemberDetail> = {},
  props: { isSelf?: boolean; hasJustJoined?: boolean } = {},
) => (
  <StaffMemberView
    member={member(over)}
    isSelf={props.isSelf ?? false}
    hasJustJoined={props.hasJustJoined ?? false}
  />
);
const press = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};
const choose = (role: string) =>
  fireEvent.change(screen.getByLabelText('New role'), { target: { value: role } });
const sentTo = (action: unknown) =>
  Object.fromEntries(
    vi.mocked(action as (...args: unknown[]) => unknown).mock.calls[0]![1] as FormData,
  );
const factOf = (label: string) => screen.getByText(label, { selector: 'dt' }).nextElementSibling;

describe('StaffMemberView', () => {
  it('says what they do and how they sign in', () => {
    render(view());

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Nadia Islam');
    expect(factOf('Role')).toHaveTextContent('Operations');
    expect(factOf('Two-step sign-in')).toHaveTextContent('Set up');
    expect(factOf('Email')).toHaveTextContent('nadia@example.comConfirmed');
    expect(factOf('Phone')).toHaveTextContent('None given');
    expect(factOf('Last seen')).toHaveTextContent('28 Dec 2026');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('warns about an email nobody has proved', () => {
    render(view({ emailVerified: false, twoStepOn: false }));

    expect(factOf('Two-step sign-in')).toHaveTextContent('Not set up');
    expect(factOf('Email')).toHaveTextContent('Not confirmed');
    expect(factOf('Email')).toHaveTextContent(
      'Nobody has proved that this address is theirs, and sign-in may be refused until they confirm it.',
    );
  });

  it('changes nothing about your own account', () => {
    render(view({}, { isSelf: true }));

    expect(
      screen.getByText(
        'This is your own account. You can change your name, phone and password on your own page. For the rest, ask another super admin.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open your account' })).toHaveAttribute(
      'href',
      '/admin/account',
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('says on arrival that a customer is now staff', () => {
    render(view({}, { hasJustJoined: true }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Nadia Islam is now staff, as Operations, and is signed out everywhere.',
    );
  });

  it('offers a two-step reset only where there is one to reset', () => {
    render(view({ twoStepOn: false }));
    expect(screen.queryByRole('button', { name: 'Reset two-step sign-in' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Sign them out' })).toBeInTheDocument();
  });

  it('offers a disabled account its role and enabling, and no sign-out', async () => {
    vi.mocked(setAccountEnabledAction).mockResolvedValue(DONE);
    render(view({ isActive: false }));

    expect(screen.getByRole('button', { name: 'Change role' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign them out' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reset two-step sign-in' })).toBeNull();
    await press('Enable account');

    expect(sentTo(setAccountEnabledAction)).toEqual({ id: 'u1', enabled: 'true' });
  });
});

describe('changing a role', () => {
  it('waits for a choice, and never offers the role they have', () => {
    render(view());

    expect(screen.getByRole('button', { name: 'Change role' })).toBeDisabled();
    expect(
      within(screen.getByLabelText('New role'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([
      'Choose a role',
      'Super admin',
      'Warehouse',
      'Marketing',
      'Support',
      'Customer (no staff access)',
    ]);
  });

  it('says what the role opens, asks, sends it and says so', async () => {
    vi.mocked(actions.changeRoleAction).mockResolvedValue(DONE);
    const { rerender } = render(view());

    choose('WAREHOUSE');
    expect(screen.getByText('Can open: Stock.')).toBeInTheDocument();
    await press('Change role');
    const question = screen.getByRole('group', { name: 'Give Nadia Islam the role Warehouse?' });
    expect(question).toHaveFocus();
    expect(question).toHaveTextContent('They are signed out everywhere and have to sign in again.');
    expect(question).not.toHaveTextContent('A super admin can open everything');
    expect(actions.changeRoleAction).not.toHaveBeenCalled();

    await press('Yes, change it');
    rerender(view({ role: 'WAREHOUSE' }));

    expect(sentTo(actions.changeRoleAction)).toEqual({ id: 'u1', from: 'OPS', role: 'WAREHOUSE' });
    expect(screen.getByRole('status')).toHaveTextContent('Nadia Islam now has the role Warehouse.');
    expect(screen.getByLabelText('New role')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Change role' })).toBeDisabled();
  });

  it('keeps the question true to the choice when that changes while it is asked', async () => {
    render(view());
    choose('WAREHOUSE');
    await press('Change role');

    choose('SUPER_ADMIN');

    expect(
      screen.getByRole('group', { name: 'Give Nadia Islam the role Super admin?' }),
    ).toHaveTextContent('A super admin can open everything and change every other account.');
  });

  it('asks differently about taking staff access away', async () => {
    render(view({ emailVerified: false }));

    choose('CUSTOMER');
    expect(screen.getByText('Cannot open this portal.')).toBeInTheDocument();
    await press('Change role');

    const question = screen.getByRole('group', {
      name: 'Take away the staff access of Nadia Islam?',
    });
    expect(question).not.toHaveTextContent('email is not confirmed');
  });

  it('keeps the choice and says why when it is refused', async () => {
    const message =
      'This is the only super admin. Promote someone else before changing this account.';
    vi.mocked(actions.changeRoleAction).mockResolvedValue({ status: 'error', message, at: 1 });
    render(view({ role: 'SUPER_ADMIN' }));

    choose('OPS');
    await press('Change role');
    await press('Yes, change it');

    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(screen.getByLabelText('New role')).toHaveValue('OPS');
  });
});

describe('the other changes', () => {
  it.each([
    {
      action: actions.signOutStaffAction,
      open: 'Sign them out',
      question: 'Sign Nadia Islam out on every device?',
      yes: 'Yes, sign them out',
      sent: { id: 'u1' },
      done: 'Nadia Islam is signed out everywhere.',
    },
    {
      action: actions.resetTwoStepAction,
      open: 'Reset two-step sign-in',
      question: 'Reset two-step sign-in for Nadia Islam?',
      yes: 'Yes, reset it',
      sent: { id: 'u1' },
      done: 'Two-step sign-in is reset for Nadia Islam, who is signed out everywhere.',
    },
    {
      action: setAccountEnabledAction,
      open: 'Disable account',
      question: 'Disable the account of Nadia Islam?',
      yes: 'Yes, disable it',
      sent: { id: 'u1', enabled: 'false' },
      done: 'The account of Nadia Islam is disabled.',
    },
  ])('asks "$question" before doing it', async ({ action, open, question, yes, sent, done }) => {
    vi.mocked(action).mockResolvedValue(DONE);
    render(view());

    await press(open);
    expect(screen.getByRole('group', { name: question })).toHaveFocus();
    expect(action).not.toHaveBeenCalled();
    await press(yes);

    expect(sentTo(action)).toEqual(sent);
    expect(screen.getByRole('status')).toHaveTextContent(done);
  });
});
