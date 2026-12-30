import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AuthSettingsView } from '../../../../lib/admin/settings/api';

vi.mock('../../../../lib/admin/settings/actions', () => ({
  saveLifetimesAction: vi.fn(),
  makeTwoStepOptionalAction: vi.fn(),
  requireTwoStepAction: vi.fn(),
}));

const actions = await import('../../../../lib/admin/settings/actions');
const { SettingsView } = await import('../SettingsView');

const DONE = { status: 'done' as const, at: 1 };
const view = ({
  settings,
  ...over
}: Partial<Omit<AuthSettingsView, 'settings'>> & {
  settings?: Partial<AuthSettingsView['settings']>;
} = {}) => (
  <SettingsView
    result={{
      ok: true,
      data: {
        settings: {
          accessTokenMinutes: 30,
          customerRefreshIdleMinutes: 43_200,
          customerRefreshAbsoluteMinutes: 129_600,
          staffRefreshIdleMinutes: 720,
          staffRefreshAbsoluteMinutes: 10_080,
          staffMfaRequired: true,
          emailVerificationGraceHours: 36,
          refreshReuseGraceSeconds: 30,
          ...settings,
        },
        fallbacks: [],
        updatedAt: '2026-12-29T10:00:00.000Z',
        ...over,
      },
    }}
  />
);
const sentTo = (action: keyof typeof actions) =>
  Object.fromEntries(vi.mocked(actions[action]).mock.calls[0]?.[1] as FormData);

beforeEach(() => {
  vi.clearAllMocks();
  for (const action of Object.values(actions)) vi.mocked(action).mockResolvedValue(DONE);
});

describe('two-step sign-in', () => {
  it('warns that a password is enough before making it optional', async () => {
    render(view());

    expect(screen.getByText('Required for all staff')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Make it optional' }));
    const question = screen.getByRole('group', { name: 'Let staff sign in with only a password?' });
    expect(question).toHaveTextContent('A stolen password is then enough to get into this portal.');
    expect(actions.makeTwoStepOptionalAction).not.toHaveBeenCalled();
    fireEvent.click(within(question).getByRole('button', { name: 'Yes, a password is enough' }));

    // The focus follows the message a moment after it is drawn.
    const done = await screen.findByText('Two-step sign-in is now optional for staff.');
    await waitFor(() => expect(done).toHaveFocus());
    expect(sentTo('makeTwoStepOptionalAction')).toEqual({ updatedAt: '2026-12-29T10:00:00.000Z' });
    expect(actions.requireTwoStepAction).not.toHaveBeenCalled();
  });

  it('says that everyone is signed out before requiring it', async () => {
    render(view({ settings: { staffMfaRequired: false }, updatedAt: null }));

    expect(screen.getByText('Optional')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Require it for all staff' }));
    const question = screen.getByRole('group', {
      name: 'Require two-step sign-in, and sign out all staff?',
    });
    expect(question).toHaveTextContent('Every staff member is signed out at once, you included.');
    fireEvent.click(within(question).getByRole('button', { name: 'Yes, require it' }));

    await waitFor(() => expect(actions.requireTwoStepAction).toHaveBeenCalled());
    expect(sentTo('requireTwoStepAction')).toEqual({ updatedAt: '' });
    expect(actions.makeTwoStepOptionalAction).not.toHaveBeenCalled();
  });
});

describe('the lifetimes', () => {
  const group = (name: string) => within(screen.getByRole('group', { name }));
  const shown = (fields: ReturnType<typeof group>, label: string) => [
    (fields.getByLabelText(label) as HTMLInputElement).value,
    (fields.getByLabelText(`${label}: unit`) as HTMLSelectElement).value,
  ];

  it('are shown in the largest whole unit', () => {
    render(view());

    expect(shown(group('Customers'), 'Signed out after no use for')).toEqual(['30', 'days']);
    expect(shown(group('Customers'), 'Signed out in any case after')).toEqual(['90', 'days']);
    expect(shown(group('Staff'), 'Signed out after no use for')).toEqual(['12', 'hours']);
    expect(shown(group('Staff'), 'Signed out in any case after')).toEqual(['7', 'days']);
    expect(shown(group('Other limits'), 'Time to confirm an email address')).toEqual([
      '36',
      'hours',
    ]);
    expect(screen.getByLabelText('Session renewed every (minutes)')).toHaveValue('30');
    expect(screen.getByLabelText('Session renewed twice within (seconds)')).toHaveValue('30');
  });

  it('are sent as they stand, with when they were saved', async () => {
    render(view());
    fireEvent.change(group('Staff').getByLabelText('Signed out after no use for'), {
      target: { value: '8' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText('Saved. It can take up to a minute to apply everywhere.'),
    ).toBeInTheDocument();
    expect(sentTo('saveLifetimesAction')).toEqual({
      updatedAt: '2026-12-29T10:00:00.000Z',
      customerIdle: '30',
      customerIdleUnit: 'days',
      customerAbsolute: '90',
      customerAbsoluteUnit: 'days',
      staffIdle: '8',
      staffIdleUnit: 'hours',
      staffAbsolute: '7',
      staffAbsoluteUnit: 'days',
      emailGrace: '36',
      emailGraceUnit: 'hours',
      renew: '30',
      reuse: '30',
    });
  });

  it('keep what was typed when they are refused', async () => {
    vi.mocked(actions.saveLifetimesAction).mockResolvedValue({
      status: 'error',
      message: 'Somebody else changed these settings.',
      at: 1,
    });
    render(view());
    const idle = group('Staff').getByLabelText('Signed out after no use for');
    fireEvent.change(idle, { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Somebody else changed these settings.',
    );
    expect(idle).toHaveValue('8');
  });
});

describe('the settings page', () => {
  it('says when they last changed, and leads to who did it', () => {
    render(view());

    expect(screen.getByText(/Last changed 29 Dec 2026, 4:00 pm\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See who changed what' })).toHaveAttribute(
      'href',
      '/admin/audit-log?what=AuthSettings',
    );
  });

  it('says when nobody ever changed them, and warns of nothing', () => {
    render(view({ updatedAt: null }));

    expect(screen.getByText(/Nobody has changed these yet\./)).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('names the saved values that could not be used', () => {
    render(view({ fallbacks: ['staffRefreshIdleMinutes', 'accessTokenMinutes'] }));

    expect(screen.getByRole('status')).toHaveTextContent(
      'Some saved values could not be used, so the usual ones are in force: Staff signed out after no use for, Session renewed every. Save the form to keep what it shows.',
    );
  });

  it('offers another try when they could not be loaded', () => {
    render(<SettingsView result={{ ok: false, status: 503 }} />);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'The sign-in settings could not be loaded just now.',
    );
    expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/admin/sign-in-settings',
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
