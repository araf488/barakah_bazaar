import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../test/intl';

vi.mock('../../../lib/account/actions', () => ({ saveAddressAction: vi.fn() }));
vi.mock('../../../lib/geo', () => ({
  fetchDivisions: vi.fn(async () => [{ nameEn: 'Dhaka', nameBn: 'ঢাকা' }]),
  fetchDistricts: vi.fn(async () => [{ nameEn: 'Dhaka', nameBn: 'ঢাকা' }]),
  fetchUnits: vi.fn(async () => [{ nameEn: 'Savar', nameBn: 'সাভার' }]),
  fetchAreas: vi.fn(async () => []),
}));

const { AddressForm } = await import('../AddressForm');
const { saveAddressAction } = await import('../../../lib/account/actions');

describe('AddressForm', () => {
  it('keeps the chosen label and place after a refusal', async () => {
    vi.mocked(saveAddressAction).mockResolvedValue({ status: 'error', error: 'nameMissing' });
    renderWithIntl(<AddressForm onDone={() => undefined} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Office' }));
    for (const [field, choice] of [
      ['Division', 'Dhaka'],
      ['District', 'Dhaka'],
      ['Upazila or thana', 'Savar'],
    ] as const) {
      await waitFor(() => expect(screen.getByLabelText(field)).toBeEnabled());
      fireEvent.change(screen.getByLabelText(field), { target: { value: choice } });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Save address' }));

    expect(await screen.findByRole('alert')).toHaveTextContent("Enter the recipient's name.");
    expect(screen.getByRole('radio', { name: 'Office' })).toBeChecked();
    expect(screen.getByLabelText('Division')).toHaveValue('Dhaka');
    expect(screen.getByLabelText('Upazila or thana')).toHaveValue('Savar');
  });
});
