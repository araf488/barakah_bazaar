import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Invitation, InvitationListQuery } from '../../../../lib/admin/staff/api';

vi.mock('../../../../lib/admin/staff/actions', () => ({
  inviteStaffAction: vi.fn(),
  resendInvitationAction: vi.fn(),
  withdrawInvitationAction: vi.fn(),
  changeRoleAction: vi.fn(),
}));

const actions = await import('../../../../lib/admin/staff/actions');
const { InvitationsView } = await import('../InvitationsView');

const DONE = { status: 'done' as const, at: 1 };
const refused = (message: string) => ({ status: 'error' as const, message, at: 1 });
const linked = (token: string, over: { id?: string; email?: string } = {}) => ({
  status: 'link' as const,
  at: 1,
  link: {
    token,
    invitation: {
      id: over.id ?? 'i1',
      email: over.email ?? 'new@example.com',
      role: 'OPS' as const,
      expiresAt: '2027-01-05T06:00:00.000Z',
    },
  },
});

const invitation = (over: Partial<Invitation> = {}): Invitation => ({
  id: 'i1',
  email: 'new@example.com',
  role: 'OPS',
  status: 'PENDING',
  isExpired: false,
  expiresAt: '2027-01-05T06:00:00.000Z',
  invitedByName: 'Nadia Islam',
  acceptedAt: null,
  revokedAt: null,
  createdAt: '2026-12-29T06:00:00.000Z',
  ...over,
});

const view = (
  items: Invitation[] = [invitation()],
  query: InvitationListQuery = { page: 1 },
  meta: { totalItems?: number; totalPages?: number; hasNextPage?: boolean } = {},
) => (
  <InvitationsView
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
  />
);
const rows = () => within(screen.getByRole('region', { name: 'Sent invitations' }));
const rowOf = (email: string) => rows().getByText(email).closest('li')!;
const press = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};
const invite = async (email = 'new@example.com') => {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'OPS' } });
  await press('Send invitation');
};
const sentTo = (action: unknown) =>
  Object.fromEntries(
    vi.mocked(action as (...args: unknown[]) => unknown).mock.calls[0]![1] as FormData,
  );
const linkInputs = () =>
  screen.queryAllByLabelText<HTMLInputElement>('Invitation link').map((input) => input.value);

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the list', () => {
  it('says who sent each invitation, for what, and until when', () => {
    render(view());

    const row = rowOf('new@example.com');
    expect(row).toHaveTextContent('Waiting');
    expect(row).toHaveTextContent('Operations');
    expect(row).toHaveTextContent('Sent by Nadia Islam on 29 Dec 2026');
    expect(row).toHaveTextContent('The link works until 5 Jan 2027');
  });

  it.each([
    [{ isExpired: true }, 'Expired', 'The link stopped working on 5 Jan 2027', true],
    [
      { status: 'ACCEPTED' as const, acceptedAt: '2026-12-30T06:00:00.000Z', isExpired: true },
      'Accepted',
      'Accepted on 30 Dec 2026',
      false,
    ],
    [
      { status: 'REVOKED' as const, revokedAt: '2026-12-31T06:00:00.000Z' },
      'Withdrawn',
      'Withdrawn on 31 Dec 2026',
      false,
    ],
  ])('shows how %j stands, with buttons only while it is open', (over, pill, when, isOpen) => {
    render(view([invitation(over)]));

    const row = rowOf('new@example.com');
    expect(within(row).getByText(pill)).toBeInTheDocument();
    expect(row).toHaveTextContent(when);
    expect(within(row).queryAllByRole('button')).toHaveLength(isOpen ? 2 : 0);
  });

  it('names no sender for the one that opened the shop', () => {
    render(view([invitation({ invitedByName: null })]));
    expect(rowOf('new@example.com')).toHaveTextContent(
      'Opened when the shop was set up, on 29 Dec 2026',
    );
  });

  it('narrows and pages, keeping the filter', () => {
    render(
      view(
        [invitation()],
        { page: 2, filter: 'open' },
        { totalItems: 45, totalPages: 3, hasNextPage: true },
      ),
    );

    const filter = within(
      screen.getByRole('navigation', { name: 'Filter by what became of them' }),
    );
    expect(filter.getByRole('link', { name: 'Waiting or expired' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(filter.getByRole('link', { name: 'Withdrawn' })).toHaveAttribute(
      'href',
      '/admin/staff/invitations?show=withdrawn',
    );
    expect(screen.getByRole('link', { name: 'Next page' })).toHaveAttribute(
      'href',
      '/admin/staff/invitations?show=open&page=3',
    );
  });

  it('tells no match from nobody invited yet', () => {
    const { unmount } = render(view([]));
    expect(screen.getByText('Nobody has been invited yet.')).toBeInTheDocument();
    unmount();

    render(view([], { page: 1, filter: 'accepted' }));
    expect(screen.getByText('No invitations match.')).toBeInTheDocument();
  });

  it('still lets you invite when the list could not be loaded', () => {
    render(<InvitationsView query={{ page: 1 }} result={{ ok: false, status: 503 }} />);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'The invitations could not be loaded just now.',
    );
    expect(screen.getByRole('button', { name: 'Send invitation' })).toBeInTheDocument();
  });
});

describe('inviting', () => {
  it('sends the address and role, clears the form and says it was emailed', async () => {
    vi.mocked(actions.inviteStaffAction).mockResolvedValue(DONE);
    render(view([]));

    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'OPS' } });
    expect(screen.getByText('Can open: Orders, Payments, Delivery.')).toBeInTheDocument();
    await invite();

    expect(sentTo(actions.inviteStaffAction)).toEqual({ email: 'new@example.com', role: 'OPS' });
    const said = screen.getByRole('status');
    expect(said).toHaveTextContent('An invitation is on its way to new@example.com.');
    expect(said).toHaveFocus();
    expect(screen.getByLabelText('Email')).toHaveValue('');
    expect(screen.getByLabelText('Role')).toHaveValue('');
    expect(linkInputs()).toEqual([]);
  });

  it('offers no customer role', () => {
    render(view([]));
    expect(within(screen.getByLabelText('Role')).queryByRole('option', { name: /Customer/ })).toBe(
      null,
    );
  });

  it('keeps what was typed and says why when it is refused', async () => {
    const message = 'That email already has an account. Change its role instead of inviting it.';
    vi.mocked(actions.inviteStaffAction).mockResolvedValue(refused(message));
    render(view([]));

    await invite();

    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(screen.getByLabelText('Email')).toHaveValue('new@example.com');
    expect(screen.getByRole('link', { name: 'Find them in Customers' })).toHaveAttribute(
      'href',
      '/admin/customers',
    );
  });
});

describe('a link to hand over', () => {
  const ADDRESS = `${window.location.origin}/admin/accept-invitation?token=`;

  it('shows the whole link with whose it is, what it gives and until when', async () => {
    vi.mocked(actions.inviteStaffAction).mockResolvedValue(linked('tok_1-a'));
    render(view([]));

    await invite();

    const box = screen.getByRole('group', { name: 'Link for new@example.com' });
    expect(box).toHaveFocus();
    expect(box).toHaveTextContent('Email is turned off, so nothing was sent');
    expect(box).toHaveTextContent('stops working on 5 Jan 2027');
    expect(box).toHaveTextContent('Whoever opens it gets the role Operations');
    expect(linkInputs()).toEqual([`${ADDRESS}tok_1-a`]);
    expect(screen.getByLabelText('Email')).toHaveValue('');
  });

  it('copies it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...window.navigator, clipboard: { writeText } });
    vi.mocked(actions.inviteStaffAction).mockResolvedValue(linked('t1'));
    render(view([]));
    await invite();

    await press('Copy link');

    expect(writeText).toHaveBeenCalledWith(`${ADDRESS}t1`);
    expect(screen.getByText('Copied.')).toBeInTheDocument();
  });

  it('selects it to copy by hand when the browser will not', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    vi.stubGlobal('navigator', { ...window.navigator, clipboard: { writeText } });
    vi.mocked(actions.inviteStaffAction).mockResolvedValue(linked('t1'));
    render(view([]));
    await invite();
    const input = screen.getByLabelText<HTMLInputElement>('Invitation link');
    input.setSelectionRange(0, 0);

    await press('Copy link');

    expect(
      screen.getByText('It could not be copied. The link is selected: copy it by hand.'),
    ).toBeInTheDocument();
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, input.value.length]);
  });

  it('keeps the links of others, and only the newest of each invitation', async () => {
    vi.mocked(actions.inviteStaffAction)
      .mockResolvedValueOnce(linked('a1'))
      .mockResolvedValueOnce(linked('b1', { id: 'i2', email: 'two@example.com' }));
    vi.mocked(actions.resendInvitationAction).mockResolvedValue(linked('a2'));
    const { rerender } = render(view([]));
    await invite();
    await invite('two@example.com');
    rerender(view());
    expect(linkInputs()).toEqual([`${ADDRESS}b1`, `${ADDRESS}a1`]);

    await press('Send a new link to new@example.com');

    expect(sentTo(actions.resendInvitationAction)).toEqual({ id: 'i1' });
    expect(linkInputs()).toEqual([`${ADDRESS}a2`, `${ADDRESS}b1`]);
    expect(screen.getByRole('group', { name: 'Link for new@example.com' })).toHaveFocus();
  });

  it('goes when its invitation is withdrawn, and only it', async () => {
    vi.mocked(actions.inviteStaffAction)
      .mockResolvedValueOnce(linked('a1'))
      .mockResolvedValueOnce(linked('b1', { id: 'i2', email: 'two@example.com' }));
    vi.mocked(actions.withdrawInvitationAction).mockResolvedValue(DONE);
    render(view());
    await invite();
    await invite('two@example.com');

    await press('Withdraw the invitation for new@example.com');
    await press('Yes, withdraw it');

    expect(linkInputs()).toEqual([`${ADDRESS}b1`]);
  });
});

describe('an open invitation', () => {
  it('says that a new link was emailed', async () => {
    vi.mocked(actions.resendInvitationAction).mockResolvedValue(DONE);
    render(view());

    await press('Send a new link to new@example.com');

    expect(screen.getByRole('status')).toHaveTextContent(
      'A new link is on its way to new@example.com. The old one no longer works.',
    );
  });

  it('is withdrawn only once confirmed, and says so when the row is gone', async () => {
    vi.mocked(actions.withdrawInvitationAction).mockResolvedValue(DONE);
    const { rerender } = render(view());

    await press('Withdraw the invitation for new@example.com');
    expect(
      screen.getByRole('group', { name: 'Withdraw the invitation for new@example.com?' }),
    ).toHaveTextContent('Nobody can join with its link after that.');
    expect(actions.withdrawInvitationAction).not.toHaveBeenCalled();
    await press('Yes, withdraw it');
    rerender(view([], { page: 1, filter: 'open' }));

    expect(sentTo(actions.withdrawInvitationAction)).toEqual({ id: 'i1' });
    const said = screen.getByRole('status');
    expect(said).toHaveTextContent('The invitation for new@example.com is withdrawn.');
    expect(said).toHaveFocus();
  });

  it.each([
    ['Send a new link to new@example.com', undefined, 'resendInvitationAction'],
    ['Withdraw the invitation for new@example.com', 'Yes, withdraw it', 'withdrawInvitationAction'],
  ] as const)('says beside it why "%s" was refused', async (open, yes, action) => {
    vi.mocked(actions[action]).mockResolvedValue(refused('This invitation is no longer open.'));
    render(view());

    await press(open);
    if (yes) {
      await press(yes);
    }

    expect(within(rowOf('new@example.com')).getByRole('alert')).toHaveTextContent(
      'This invitation is no longer open.',
    );
  });
});
