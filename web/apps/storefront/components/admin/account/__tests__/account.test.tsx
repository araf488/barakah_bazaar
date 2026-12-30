import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DeviceSession } from '../../../../lib/account/security';
import { renderWithIntl } from '../../../../test/intl';

vi.mock('../../../../lib/account/securityActions', () => ({ changePasswordAction: vi.fn() }));
vi.mock('../../../../lib/admin/account/actions', () => ({
  saveProfileAction: vi.fn(),
  changeStaffPasswordAction: vi.fn(),
  endDeviceAction: vi.fn(),
  endEveryDeviceAction: vi.fn(),
}));

const actions = await import('../../../../lib/admin/account/actions');
const { changePasswordAction } = await import('../../../../lib/account/securityActions');
const { ProfileView } = await import('../ProfileView');
const { SecurityView } = await import('../SecurityView');

const DONE = { status: 'done' as const, at: 1 };
const USER = {
  id: 'u1',
  email: 'rahim@barakah.test',
  fullName: 'Rahim Uddin',
  phone: '+8801712345678',
  phoneVerified: false,
  role: 'OPS' as const,
  createdAt: '2026-11-01T06:00:00.000Z',
};
const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const device = (id: string, over: Partial<DeviceSession> = {}): DeviceSession => ({
  id,
  deviceId: id,
  userAgent: null,
  ipAddress: null,
  createdAt: '2026-12-01T06:00:00.000Z',
  lastUsedAt: null,
  current: false,
  ...over,
});
const sentTo = (action: 'saveProfileAction' | 'endDeviceAction') =>
  Object.fromEntries(vi.mocked(actions[action]).mock.calls[0]?.[1] as FormData);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(actions.saveProfileAction).mockResolvedValue(DONE);
  vi.mocked(actions.endDeviceAction).mockResolvedValue(DONE);
});

describe('ProfileView', () => {
  it('starts from what is stored, and says who changes the rest', () => {
    renderWithIntl(<ProfileView user={USER} />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Your account');
    expect(screen.getByLabelText(/^Full name/)).toHaveValue('Rahim Uddin');
    const phone = screen.getByLabelText(/^Phone number/);
    expect(phone).toHaveValue('01712345678');
    expect(phone).toHaveAttribute('type', 'tel');
    expect(phone).toHaveAttribute('autocomplete', 'tel');
    expect(screen.getByText('rahim@barakah.test')).toBeInTheDocument();
    expect(screen.getByText('Operations')).toBeInTheDocument();
    expect(screen.getByText('Only a super admin can change it.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Email/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Profile' })).toHaveAttribute('aria-current', 'page');
  });

  it('does not send a super admin to a super admin, and copes with nothing stored', () => {
    renderWithIntl(
      <ProfileView user={{ ...USER, role: 'SUPER_ADMIN', fullName: null, phone: null }} />,
    );

    expect(screen.queryByText('Only a super admin can change it.')).toBeNull();
    expect(screen.getByLabelText(/^Full name/)).toHaveValue('');
    expect(screen.getByLabelText(/^Phone number/)).toHaveValue('');
  });

  it('sends the name and phone, and says they are saved', async () => {
    renderWithIntl(<ProfileView user={USER} />);
    fireEvent.change(screen.getByLabelText(/^Full name/), { target: { value: 'Rahim Khan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Your details are saved.')).toBeInTheDocument();
    expect(sentTo('saveProfileAction')).toEqual({ fullName: 'Rahim Khan', phone: '01712345678' });
  });

  it('keeps what was typed when it is refused', async () => {
    vi.mocked(actions.saveProfileAction).mockResolvedValue({
      status: 'error',
      message: 'That phone number is already used by another account.',
      at: 1,
    });
    renderWithIntl(<ProfileView user={USER} />);
    const phone = screen.getByLabelText(/^Phone number/);
    fireEvent.change(phone, { target: { value: '01812345678' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That phone number is already used by another account.',
    );
    expect(phone).toHaveValue('01812345678');
  });
});

describe('SecurityView', () => {
  const both = {
    ok: true as const,
    sessions: [
      device('this', { current: true }),
      device('phone', {
        userAgent: CHROME_ANDROID,
        ipAddress: '103.4.5.0',
        lastUsedAt: '2026-12-20T06:00:00.000Z',
      }),
    ],
  };

  it('changes the password through the staff session, never the customer’s', async () => {
    vi.mocked(actions.changeStaffPasswordAction).mockResolvedValue({ status: 'changed', at: 1 });
    renderWithIntl(<SecurityView devices={both} />);
    fireEvent.submit(screen.getByRole('button', { name: 'Change password' }).closest('form')!);

    await waitFor(() => expect(actions.changeStaffPasswordAction).toHaveBeenCalled());
    expect(changePasswordAction).not.toHaveBeenCalled();
  });

  it('lists the devices, with a way out of every one but this', () => {
    renderWithIntl(<SecurityView devices={both} />);

    const [here, phone] = within(
      screen.getByRole('region', { name: 'Where you are signed in' }),
    ).getAllByRole('listitem');
    expect(here).toHaveTextContent('This device');
    expect(within(here!).queryByRole('button')).toBeNull();
    expect(phone).toHaveTextContent('Chrome on Android');
    expect(phone).toHaveTextContent('Network 103.4.5.0');
    expect(phone).toHaveTextContent(/20 Dec/);
    expect(screen.queryByText('No other device is signed in to your account.')).toBeNull();
  });

  it('signs one device out and says which', async () => {
    renderWithIntl(<SecurityView devices={both} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out Chrome on Android' }));

    expect(await screen.findByText('Chrome on Android is signed out.')).toBeInTheDocument();
    expect(sentTo('endDeviceAction')).toEqual({ id: 'phone' });
  });

  it('asks before signing out of everything', async () => {
    vi.mocked(actions.endEveryDeviceAction).mockResolvedValue({ status: 'idle' });
    renderWithIntl(<SecurityView devices={both} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out of all devices' }));

    const question = screen.getByRole('group');
    expect(question).toHaveTextContent(
      'Every device, this one included, goes back to the sign-in page.',
    );
    expect(actions.endEveryDeviceAction).not.toHaveBeenCalled();
    fireEvent.click(within(question).getAllByRole('button')[0]!);
    await waitFor(() => expect(actions.endEveryDeviceAction).toHaveBeenCalled());
  });

  it('says when this is the only one', () => {
    renderWithIntl(
      <SecurityView devices={{ ok: true, sessions: [device('this', { current: true })] }} />,
    );

    expect(screen.getByText('No other device is signed in to your account.')).toBeInTheDocument();
  });

  it('keeps the password form when the devices cannot be read', () => {
    renderWithIntl(<SecurityView devices={{ ok: false }} />);

    expect(screen.getByRole('button', { name: 'Change password' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Where you are signed in' })).toBeNull();
    expect(screen.getByRole('link', { name: /again/i })).toHaveAttribute(
      'href',
      '/admin/account/security',
    );
  });
});
