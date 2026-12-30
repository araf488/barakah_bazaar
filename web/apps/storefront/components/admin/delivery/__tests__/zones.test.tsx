import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../../test/intl';
import type { DeliveryZone } from '../../../../lib/admin/delivery/api';
import { theDefault, zone } from './fixtures';

vi.mock('../../../../lib/geo', () => ({
  fetchDivisions: vi.fn(),
  fetchDistricts: vi.fn(),
  fetchUnits: vi.fn(),
  fetchAreas: vi.fn(),
}));
vi.mock('../../../../lib/admin/delivery/actions', () => ({
  createZoneAction: vi.fn(),
  updateZoneAction: vi.fn(),
  switchZoneAction: vi.fn(),
  makeDefaultZoneAction: vi.fn(),
}));

const geo = await import('../../../../lib/geo');
const actions = await import('../../../../lib/admin/delivery/actions');
const { ZonesView } = await import('../ZonesView');
const { NewZoneView, ZoneView } = await import('../ZoneView');

const place = (nameEn: string) => ({ nameEn, nameBn: null });
const DONE = { status: 'done' as const, at: 1 };
const refused = (message: string) => ({ status: 'error' as const, message, at: 1 });
const rule = (unit: string) => ({ division: 'Dhaka', district: 'Dhaka', unit });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(geo.fetchDivisions).mockResolvedValue([place('Dhaka'), place('Sylhet')]);
  vi.mocked(geo.fetchDistricts).mockResolvedValue([place('Dhaka'), place('Gazipur')]);
  vi.mocked(geo.fetchUnits).mockResolvedValue([place('Gulshan'), place('Savar')]);
});

const press = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};
const show = async (ui: ReactElement) => {
  const view = renderWithIntl(ui);
  await act(async () => {});
  return view;
};
const change = async (label: string, value: string) => {
  await act(async () => {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  });
};
const sentTo = (action: unknown) => {
  const data = vi.mocked(action as (...args: unknown[]) => unknown).mock.calls[0]![1] as FormData;
  return { ...Object.fromEntries(data), place: data.getAll('place') };
};
const places = () => {
  const list = screen.queryByRole('list', { name: 'Places in this zone' });
  return list
    ? within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    : [];
};

describe('ZonesView', () => {
  const list = (zones: DeliveryZone[]) =>
    renderWithIntl(<ZonesView result={{ ok: true, data: zones }} />);
  const row = (name: RegExp) => screen.getByRole('link', { name });
  const NO_DEFAULT = /^There is no default zone switched on/;

  it('says what each zone costs and which addresses pay it', () => {
    list([zone(), theDefault()]);

    expect(row(/Inner Dhaka/)).toHaveAttribute('href', '/admin/delivery/z1');
    expect(row(/Inner Dhaka/)).toHaveTextContent('৳60.00 delivery');
    expect(row(/Inner Dhaka/)).toHaveTextContent('Free from ৳1,500.00');
    expect(row(/Inner Dhaka/)).toHaveTextContent('Gulshan, Dhaka');
    expect(row(/Inner Dhaka/)).not.toHaveTextContent('Default');
    expect(row(/Rest of Bangladesh/)).toHaveTextContent('Default');
    expect(row(/Rest of Bangladesh/)).toHaveTextContent('Every address no other zone names');
    expect(row(/Rest of Bangladesh/)).toHaveTextContent('Never free');
    expect(row(/Rest of Bangladesh/)).not.toHaveTextContent('No places yet');
    expect(screen.getByText('2 zones')).toBeInTheDocument();
    expect(screen.queryByText(NO_DEFAULT)).not.toBeInTheDocument();
  });

  it('says when a zone names no place, and names the default’s own places too', () => {
    list([zone({ rules: [] }), theDefault({ rules: [rule('Savar')] })]);

    expect(row(/Inner Dhaka/)).toHaveTextContent('No places yet, so no address pays this fee');
    expect(row(/Rest of Bangladesh/)).toHaveTextContent('Every address no other zone names');
    expect(row(/Rest of Bangladesh/)).toHaveTextContent('Savar, Dhaka');
  });

  it('lists the zones that are on first and marks the others', () => {
    list([zone({ nameEn: 'Old', isActive: false }), theDefault()]);

    const rows = screen.getAllByRole('link', { name: /delivery/ }).map((link) => link.textContent);
    expect(rows[0]).toContain('Rest of Bangladesh');
    expect(rows[0]).not.toContain('Off');
    expect(rows[1]).toContain('OldOff');
  });

  it.each([
    ['missing', [zone()]],
    ['off', [theDefault({ isActive: false })]],
  ])('warns when the default zone is %s', (_case, zones) => {
    list(zones);
    expect(screen.getByRole('alert')).toHaveTextContent(NO_DEFAULT);
  });

  it('says there are none, and always offers to add one', () => {
    list([]);

    expect(
      screen.getByText('No zones yet. Nobody can order until there is a default zone.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add a zone' })).toHaveAttribute(
      'href',
      '/admin/delivery/new',
    );
  });

  it('says when they could not be loaded, without a count', () => {
    renderWithIntl(<ZonesView result={{ ok: false, status: 503 }} />);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'The delivery zones could not be loaded just now.',
    );
    expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/admin/delivery',
    );
    expect(screen.queryByText('0 zones')).not.toBeInTheDocument();
  });

  it('marks its tab', () => {
    list([]);
    const tabs = within(screen.getByRole('navigation', { name: 'Delivery pages' }));
    expect(tabs.getByRole('link', { name: 'Zones' })).toHaveAttribute('aria-current', 'page');
    expect(tabs.getByRole('link', { name: 'Slots' })).toHaveAttribute(
      'href',
      '/admin/delivery/slots',
    );
    expect(tabs.getByRole('link', { name: 'Slots' })).not.toHaveAttribute('aria-current');
  });
});

describe('zone form', () => {
  it('starts an edit from what is saved and sends all of it, but not whether it is on', async () => {
    vi.mocked(actions.updateZoneAction).mockResolvedValue(DONE);
    await show(<ZoneView zone={zone({ nameBn: 'ঢাকা' })} others={[]} />);

    await press('Save zone');

    expect(sentTo(actions.updateZoneAction)).toEqual({
      id: 'z1',
      nameEn: 'Inner Dhaka',
      nameBn: 'ঢাকা',
      fee: '60.00',
      freeFrom: '1500.00',
      place: ['["Dhaka","Dhaka","Gulshan"]'],
    });
    expect(screen.getByText('Zone saved.')).toBeInTheDocument();
  });

  it('starts a new zone empty, and adds it', async () => {
    vi.mocked(actions.createZoneAction).mockResolvedValue(refused('Enter a name.'));
    await show(<NewZoneView others={[]} />);

    expect(screen.queryByRole('button', { name: 'Switch off' })).not.toBeInTheDocument();
    await press('Add zone');

    expect(sentTo(actions.createZoneAction)).toEqual({
      nameEn: '',
      nameBn: '',
      fee: '',
      freeFrom: '',
      place: [],
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a name.');
    expect(actions.updateZoneAction).not.toHaveBeenCalled();
  });

  it('keeps a free fee as 0 rather than empty', async () => {
    await show(<ZoneView zone={zone({ feePoysha: 0, freeAbovePoysha: null })} others={[]} />);
    expect(screen.getByLabelText('Delivery fee in taka')).toHaveValue('0.00');
    expect(screen.getByLabelText('Free delivery from, in taka (optional)')).toHaveValue('');
  });

  it('adds a division, a district or a thana, and stays where the next one is near', async () => {
    vi.mocked(actions.createZoneAction).mockResolvedValue(refused('No.'));
    await show(<NewZoneView others={[]} />);

    await change('Division', 'Sylhet');
    await press('Add place');
    expect(screen.getByLabelText('Division')).toHaveValue('');

    await change('Division', 'Dhaka');
    await change('District', 'Gazipur');
    await press('Add place');
    expect(screen.getByLabelText('Division')).toHaveValue('Dhaka');
    expect(screen.getByLabelText('District')).toHaveValue('');

    await change('District', 'Dhaka');
    await change('Upazila or thana', 'Savar');
    await press('Add place');
    expect(screen.getByLabelText('District')).toHaveValue('Dhaka');
    expect(screen.getByLabelText('Upazila or thana')).toHaveValue('');
    expect(screen.getByRole('status')).toHaveTextContent(
      'Savar, Dhaka added. Save the zone to keep it.',
    );

    expect(places()).toEqual(['Savar, Dhaka', 'All of Gazipur district', 'All of Sylhet division']);
    await press('Add zone');
    expect(sentTo(actions.createZoneAction)).toEqual({
      nameEn: '',
      nameBn: '',
      fee: '',
      freeFrom: '',
      place: ['["Dhaka","Dhaka","Savar"]', '["Dhaka","Gazipur",null]', '["Sylhet",null,null]'],
    });
  });

  it('says what leaving a level open covers', async () => {
    await show(<NewZoneView others={[]} />);
    await change('Division', 'Dhaka');
    await change('District', 'Gazipur');

    expect(screen.getByRole('option', { name: 'All of Dhaka division' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'All of Gazipur district' })).toBeInTheDocument();
  });

  it('starts the levels below again when one above changes', async () => {
    vi.mocked(actions.createZoneAction).mockResolvedValue(refused('No.'));
    await show(<NewZoneView others={[]} />);
    await change('Division', 'Dhaka');
    await change('District', 'Dhaka');
    await change('Upazila or thana', 'Savar');
    await change('Division', 'Sylhet');
    await press('Add place');

    expect(places()).toEqual(['All of Sylhet division']);
  });

  it('sends a place that was chosen but never added, for the save to say so', async () => {
    vi.mocked(actions.updateZoneAction).mockResolvedValue(refused('Not added.'));
    await show(<ZoneView zone={zone()} others={[]} />);
    await change('Division', 'Dhaka');
    await change('District', 'Gazipur');

    await press('Save zone');

    expect(sentTo(actions.updateZoneAction)).toMatchObject({
      notAdded: 'All of Gazipur district',
      place: ['["Dhaka","Dhaka","Gulshan"]'],
    });
  });

  it('forgets a choice that is set back', async () => {
    vi.mocked(actions.updateZoneAction).mockResolvedValue(DONE);
    await show(<ZoneView zone={zone()} others={[]} />);
    await change('Division', 'Dhaka');
    await change('Division', '');

    await press('Save zone');

    expect(sentTo(actions.updateZoneAction)).not.toHaveProperty('notAdded');
  });

  it('adds nothing without a division, or a place it already has', async () => {
    await show(<ZoneView zone={zone()} others={[]} />);

    await press('Add place');
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a division first.');

    await change('Division', 'Dhaka');
    await change('District', 'Dhaka');
    await change('Upazila or thana', 'Gulshan');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await press('Add place');

    expect(screen.getByRole('alert')).toHaveTextContent('Gulshan, Dhaka is already in this zone.');
    expect(places()).toEqual(['Gulshan, Dhaka']);
  });

  it('names the zone that has a place already', async () => {
    const outer = zone({ id: 'z2', nameEn: 'Outer', isActive: false, rules: [rule('Savar')] });
    await show(<ZoneView zone={zone()} others={[theDefault(), outer]} />);
    await change('Division', 'Dhaka');
    await change('District', 'Dhaka');
    await change('Upazila or thana', 'Savar');

    await press('Add place');

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Savar, Dhaka is in the zone “Outer”. Remove it there first.',
    );
    expect(places()).toEqual(['Gulshan, Dhaka']);
  });

  it('stops at 500 places', async () => {
    const many = Array.from({ length: 500 }, (_, index) => rule(`Unit ${index}`));
    await show(<ZoneView zone={zone({ rules: many })} others={[]} />);

    // Both are found by their words. Looking them up by label or role tests every element of a page
    // that lists 500 places, which took this test past its time limit on a busy machine.
    const division = screen.getByText<HTMLLabelElement>('Division', { selector: 'label' }).control!;
    await act(async () => {
      fireEvent.change(division, { target: { value: 'Sylhet' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByText('Add place', { selector: 'button' }));
    });

    expect(screen.getByRole('alert')).toHaveTextContent(/^A zone can name at most 500 places\./);
  });

  it('removes a place, moving the focus to the next one, then to the button that adds', async () => {
    await show(
      <ZoneView zone={zone({ rules: ['Savar', 'Gulshan', 'Dohar'].map(rule) })} others={[]} />,
    );
    expect(places()).toEqual(['Dohar, Dhaka', 'Gulshan, Dhaka', 'Savar, Dhaka']);

    await press('Remove Gulshan, Dhaka');
    expect(places()).toEqual(['Dohar, Dhaka', 'Savar, Dhaka']);
    expect(screen.getByRole('button', { name: 'Remove Savar, Dhaka' })).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Gulshan, Dhaka removed. Save the zone to keep the change.',
    );

    await press('Remove Savar, Dhaka');
    expect(screen.getByRole('button', { name: 'Remove Dohar, Dhaka' })).toHaveFocus();
    await press('Remove Dohar, Dhaka');
    expect(screen.getByRole('button', { name: 'Add place' })).toHaveFocus();
    expect(screen.getByText('No places yet.')).toBeInTheDocument();
  });

  it('asks for a save until the zone is saved, and still does after a refusal', async () => {
    vi.mocked(actions.updateZoneAction)
      .mockResolvedValueOnce(refused('Could not save it.'))
      .mockResolvedValueOnce(DONE)
      .mockResolvedValueOnce(refused('Could not save it again.'));
    await show(<ZoneView zone={zone({ rules: [rule('Gulshan'), rule('Savar')] })} others={[]} />);
    const removed = 'Gulshan, Dhaka removed. Save the zone to keep the change.';
    await press('Remove Gulshan, Dhaka');

    await press('Save zone');
    expect(await screen.findByText('Could not save it.')).toBeInTheDocument();
    expect(screen.getByText(removed)).toBeInTheDocument();

    await press('Save zone');
    expect(await screen.findByText('Zone saved.')).toBeInTheDocument();
    expect(screen.queryByText(removed)).toBeNull();
    expect(places()).toEqual(['Savar, Dhaka']);

    await press('Remove Savar, Dhaka');
    await press('Save zone');
    expect(await screen.findByText('Could not save it again.')).toBeInTheDocument();
    expect(
      screen.getByText('Savar, Dhaka removed. Save the zone to keep the change.'),
    ).toBeInTheDocument();
  });

  it('explains what places mean on the default zone', async () => {
    await show(<ZoneView zone={theDefault()} others={[]} />);
    expect(screen.getByRole('group', { name: 'Places' })).toHaveAccessibleDescription(
      /^This is the default zone, so it already covers every address/,
    );
  });
});

describe('what a zone is', () => {
  it('asks before it becomes the default, and says when it is', async () => {
    vi.mocked(actions.makeDefaultZoneAction).mockResolvedValue(DONE);
    const view = await show(<ZoneView zone={zone()} others={[]} />);

    await press('Make default');
    expect(screen.getByRole('group', { name: 'Make Inner Dhaka the default zone?' })).toHaveFocus();
    expect(actions.makeDefaultZoneAction).not.toHaveBeenCalled();
    await press('Yes, make it the default');

    expect(sentTo(actions.makeDefaultZoneAction)).toMatchObject({ id: 'z1' });
    const said = await screen.findByText('Inner Dhaka is now the default zone.');
    await waitFor(() => expect(said).toHaveFocus());

    view.rerender(<ZoneView zone={zone({ isDefault: true })} others={[]} />);
    expect(screen.getByText('Inner Dhaka is now the default zone.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'This is the default zone' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Make default' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Switch off' })).not.toBeInTheDocument();
  });

  it('asks before switching it off, then offers only to switch it on', async () => {
    vi.mocked(actions.switchZoneAction).mockResolvedValue(DONE);
    const view = await show(<ZoneView zone={zone()} others={[]} />);

    await press('Switch off');
    await press('Yes, switch it off');
    expect(sentTo(actions.switchZoneAction)).toMatchObject({ id: 'z1', on: 'false' });
    expect(await screen.findByText('Inner Dhaka is off.')).toBeInTheDocument();

    view.rerender(<ZoneView zone={zone({ isActive: false })} others={[]} />);
    expect(screen.queryByRole('button', { name: 'Make default' })).not.toBeInTheDocument();
    vi.mocked(actions.switchZoneAction).mockClear();
    await press('Switch on');
    expect(sentTo(actions.switchZoneAction)).toMatchObject({ id: 'z1', on: 'true' });
    expect(await screen.findByText('Inner Dhaka is on again.')).toBeInTheDocument();
  });

  it('can switch on a default zone that is off', async () => {
    await show(<ZoneView zone={theDefault({ isActive: false })} others={[]} />);
    expect(screen.getByRole('button', { name: 'Switch on' })).toBeInTheDocument();
  });

  it('shows why a change was refused', async () => {
    vi.mocked(actions.switchZoneAction).mockResolvedValue(refused('This is the default zone.'));
    await show(<ZoneView zone={zone()} others={[]} />);

    await press('Switch off');
    await press('Yes, switch it off');

    expect(screen.getByRole('alert')).toHaveTextContent('This is the default zone.');
    expect(screen.queryByText('Inner Dhaka is off.')).not.toBeInTheDocument();
  });
});
