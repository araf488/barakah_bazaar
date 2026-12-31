import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { guestDetails } from '../../../../test/guest';
import { renderWithIntl } from '../../../../test/intl';

vi.mock('../../../../lib/guest/actions', () => ({ saveGuestDetailsAction: vi.fn() }));
vi.mock('../../../../lib/geo', () => ({
  fetchDivisions: vi.fn(async () => [{ nameEn: 'Dhaka', nameBn: 'ঢাকা' }]),
  fetchDistricts: vi.fn(async () => [{ nameEn: 'Dhaka', nameBn: 'ঢাকা' }]),
  fetchUnits: vi.fn(async () => [{ nameEn: 'Savar', nameBn: 'সাভার' }]),
  fetchAreas: vi.fn(async () => []),
}));

const { GuestDetailsForm } = await import('../GuestDetailsForm');
const { saveGuestDetailsAction } = await import('../../../../lib/guest/actions');

const submitted = () => Object.fromEntries(vi.mocked(saveGuestDetailsAction).mock.calls[0]![1]);
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(saveGuestDetailsAction).mockResolvedValue({ status: 'idle' });
});

describe('GuestDetailsForm', () => {
  it('asks for a name, a phone and an address, and says the email is optional', async () => {
    renderWithIntl(<GuestDetailsForm details={null} />);

    expect(screen.getByLabelText("Recipient's name")).toBeRequired();
    expect(screen.getByLabelText('Mobile number')).toBeRequired();
    expect(screen.getByLabelText('House, road and a landmark')).toBeRequired();
    const email = screen.getByLabelText('Email (optional)');
    expect(email).not.toBeRequired();
    expect(email).toHaveAccessibleDescription('We send news of your order here.');
    expect(await screen.findByRole('option', { name: 'Dhaka' })).toBeInTheDocument();
  });

  it('opens with what was saved, and sends it all', async () => {
    renderWithIntl(
      <GuestDetailsForm details={guestDetails({ email: 'guest@example.com', postCode: '1340' })} />,
    );
    await waitFor(() => expect(screen.getByLabelText('Upazila or thana')).toHaveValue('Savar'));
    submit();

    await waitFor(() => expect(saveGuestDetailsAction).toHaveBeenCalled());
    expect(submitted()).toEqual({
      recipientName: 'Test Guest',
      phone: '01712345678',
      email: 'guest@example.com',
      division: 'Dhaka',
      district: 'Dhaka',
      unit: 'Savar',
      addressLine: 'House 12, Road 4',
      postCode: '1340',
    });
  });

  it('opens a place that is not in the lists as it was typed', () => {
    renderWithIntl(
      <GuestDetailsForm details={guestDetails({ unlistedLocation: true, unit: 'Char Village' })} />,
    );
    expect(screen.getByRole('checkbox', { name: 'My area is not in the list' })).toBeChecked();
    expect(screen.getByLabelText('Upazila, thana or area name')).toHaveValue('Char Village');
  });

  it('keeps the chosen place after a refusal', async () => {
    vi.mocked(saveGuestDetailsAction).mockResolvedValue({
      status: 'error',
      error: 'phoneInvalid',
      at: 1,
    });
    renderWithIntl(<GuestDetailsForm details={guestDetails()} />);
    await waitFor(() => expect(screen.getByLabelText('Upazila or thana')).toHaveValue('Savar'));
    submit();

    await screen.findByRole('alert');
    expect(screen.getByLabelText('Division')).toHaveValue('Dhaka');
    expect(screen.getByLabelText('District')).toHaveValue('Dhaka');
    expect(screen.getByLabelText('Upazila or thana')).toHaveValue('Savar');
  });

  it.each([
    ['emailInvalid', 'Email (optional)', 'That email address does not look right.'],
    ['phoneInvalid', 'Mobile number', 'Enter a Bangladeshi mobile number, such as 01712345678.'],
  ] as const)(
    'marks the field %s is about and keeps what was typed',
    async (error, label, says) => {
      vi.mocked(saveGuestDetailsAction).mockResolvedValue({ status: 'error', error, at: 1 });
      renderWithIntl(<GuestDetailsForm details={null} />);
      fireEvent.change(screen.getByLabelText(label), { target: { value: 'wrong' } });
      submit();

      expect(await screen.findByRole('alert')).toHaveTextContent(says);
      expect(screen.getByLabelText(label)).toHaveValue('wrong');
      expect(screen.getByLabelText(label)).toHaveAttribute('aria-invalid', 'true');
      expect(screen.getByLabelText("Recipient's name")).not.toHaveAttribute('aria-invalid', 'true');
    },
  );
});
