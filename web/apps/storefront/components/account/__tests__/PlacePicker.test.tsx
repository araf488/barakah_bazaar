import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../test/intl';

vi.mock('../../../lib/geo', () => ({
  fetchDivisions: vi.fn(),
  fetchDistricts: vi.fn(),
  fetchUnits: vi.fn(),
  fetchAreas: vi.fn(),
}));

const geo = await import('../../../lib/geo');
const { PlacePicker } = await import('../PlacePicker');

const EMPTY = { division: '', district: '', unit: '', area: '' };
const select = (label: string) => screen.getByLabelText(label) as HTMLSelectElement;
const choose = async (label: string, value: string) => {
  await waitFor(() =>
    expect(select(label).querySelector(`option[value="${value}"]`)).not.toBeNull(),
  );
  await act(async () => {
    fireEvent.change(select(label), { target: { value } });
  });
};

beforeEach(() => {
  vi.mocked(geo.fetchDivisions)
    .mockReset()
    .mockResolvedValue([{ nameEn: 'Dhaka', nameBn: 'ঢাকা' }]);
  vi.mocked(geo.fetchDistricts)
    .mockReset()
    .mockResolvedValue([{ nameEn: 'Dhaka', nameBn: 'ঢাকা' }]);
  vi.mocked(geo.fetchUnits)
    .mockReset()
    .mockResolvedValue([{ nameEn: 'Gulshan', nameBn: 'গুলশান' }]);
  vi.mocked(geo.fetchAreas)
    .mockReset()
    .mockResolvedValue([{ nameEn: 'Banani', nameBn: 'বনানী', postCode: '1213' }]);
});

describe('PlacePicker', () => {
  it('loads each level once the level above is chosen, and reports the area', async () => {
    const onArea = vi.fn();
    renderWithIntl(
      <PlacePicker
        initial={EMPTY}
        initialUnlisted={false}
        onArea={onArea}
        invalid={false}
        errorId="e"
      />,
    );

    expect(select('District')).toBeDisabled();
    await choose('Division', 'Dhaka');
    expect(geo.fetchDistricts).toHaveBeenCalledWith('Dhaka');
    await choose('District', 'Dhaka');
    await choose('Upazila or thana', 'Gulshan');
    expect(geo.fetchAreas).toHaveBeenCalledWith('Dhaka', 'Gulshan');
    await choose('Area or union (optional)', 'Banani');

    expect(onArea).toHaveBeenCalledWith({ nameEn: 'Banani', nameBn: 'বনানী', postCode: '1213' });
  });

  it('shows Bangla names on a Bangla page while submitting the English ones', async () => {
    renderWithIntl(
      <PlacePicker
        initial={EMPTY}
        initialUnlisted={false}
        onArea={vi.fn()}
        invalid={false}
        errorId="e"
      />,
      'bn',
    );
    await waitFor(() => expect(screen.getByRole('option', { name: 'ঢাকা' })).toHaveValue('Dhaka'));
  });

  it('clears the lower levels when a higher one changes', async () => {
    vi.mocked(geo.fetchDistricts).mockResolvedValue([
      { nameEn: 'Dhaka', nameBn: null },
      { nameEn: 'Gazipur', nameBn: null },
    ]);
    renderWithIntl(
      <PlacePicker
        initial={EMPTY}
        initialUnlisted={false}
        onArea={vi.fn()}
        invalid={false}
        errorId="e"
      />,
    );
    await choose('Division', 'Dhaka');
    await choose('District', 'Dhaka');
    await choose('Upazila or thana', 'Gulshan');

    await choose('District', 'Gazipur');

    expect(select('Upazila or thana').value).toBe('');
  });

  it('offers a retry when a list fails to load', async () => {
    vi.mocked(geo.fetchDivisions).mockRejectedValueOnce(new Error('offline'));
    renderWithIntl(
      <PlacePicker
        initial={EMPTY}
        initialUnlisted={false}
        onArea={vi.fn()}
        invalid={false}
        errorId="e"
      />,
    );

    const retry = await screen.findByRole('button', { name: 'Try again' });
    await act(async () => {
      fireEvent.click(retry);
    });

    await waitFor(() => expect(screen.getByRole('option', { name: 'Dhaka' })).toBeInTheDocument());
    expect(geo.fetchDivisions).toHaveBeenCalledTimes(2);
  });

  it('turns upazila and area into free text when the area is not listed', async () => {
    renderWithIntl(
      <PlacePicker
        initial={EMPTY}
        initialUnlisted={false}
        onArea={vi.fn()}
        invalid={false}
        errorId="e"
      />,
    );

    fireEvent.click(screen.getByLabelText('My area is not in the list'));

    expect(screen.getByLabelText('Upazila, thana or area name').tagName).toBe('INPUT');
    expect(screen.getByLabelText('Area (optional)').tagName).toBe('INPUT');
    expect(screen.getByLabelText('Division').tagName).toBe('SELECT');
  });

  it('marks the missing levels when the form says the place is incomplete', async () => {
    renderWithIntl(
      <PlacePicker initial={EMPTY} initialUnlisted={false} onArea={vi.fn()} invalid errorId="e" />,
    );
    expect(select('Division')).toHaveAttribute('aria-invalid', 'true');
    expect(select('Division')).toHaveAttribute('aria-describedby', 'e');
  });

  describe('editing a saved place', () => {
    const SAVED = { division: 'Dhaka', district: 'Dhaka', unit: 'Gulshan', area: 'Banani' };
    const open = async () => {
      const { container } = renderWithIntl(
        <form>
          <PlacePicker
            initial={SAVED}
            initialUnlisted={false}
            onArea={vi.fn()}
            invalid={false}
            errorId="e"
          />
        </form>,
      );
      await act(async () => {});
      return () => Object.fromEntries(new FormData(container.querySelector('form')!));
    };

    it('submits it once the lists are in', async () => {
      const values = await open();
      expect(values()).toEqual(SAVED);
    });

    it('still submits it while the lists are on their way', async () => {
      const waiting = () => new Promise<never>(() => undefined);
      vi.mocked(geo.fetchDivisions).mockImplementation(waiting);
      vi.mocked(geo.fetchAreas).mockImplementation(waiting);

      const values = await open();

      expect(values()).toEqual(SAVED);
    });

    it('does not lose the area when its list cannot be loaded', async () => {
      vi.mocked(geo.fetchAreas).mockRejectedValue(new Error('offline'));

      const values = await open();

      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
      expect(values()).toEqual(SAVED);
    });

    it('asks again for a name the list does not have', async () => {
      vi.mocked(geo.fetchAreas).mockResolvedValue([
        { nameEn: 'Baridhara', nameBn: null, postCode: '1212' },
      ]);

      const values = await open();

      expect(values()).toEqual({ ...SAVED, area: '' });
    });
  });

  it('leaves out "not in the list" where only listed places will do', () => {
    renderWithIntl(
      <PlacePicker
        initial={EMPTY}
        initialUnlisted={false}
        listedOnly
        onArea={vi.fn()}
        invalid={false}
        errorId="e"
      />,
    );

    expect(screen.queryByLabelText('My area is not in the list')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Division')).toBeInTheDocument();
  });
});
