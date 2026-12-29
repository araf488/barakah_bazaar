import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../../test/intl';
import type { Hub } from '../../../../lib/admin/stock/api';
import { hub } from './fixtures';

vi.mock('../../../../lib/geo', () => ({
  fetchDivisions: vi.fn(),
  fetchDistricts: vi.fn(),
  fetchUnits: vi.fn(),
  fetchAreas: vi.fn(),
}));
vi.mock('../../../../lib/admin/stock/hubActions', () => ({
  createHubAction: vi.fn(),
  updateHubAction: vi.fn(),
  setHubOpenAction: vi.fn(),
}));

const geo = await import('../../../../lib/geo');
const actions = await import('../../../../lib/admin/stock/hubActions');
const { HubsView } = await import('../HubsView');
const { HubView, NewHubView } = await import('../HubView');

const place = (nameEn: string) => ({ nameEn, nameBn: null });
const DONE = { status: 'done' as const, at: 1 };
const refused = (message: string) => ({ status: 'error' as const, message, at: 1 });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(geo.fetchDivisions).mockResolvedValue([place('Dhaka')]);
  vi.mocked(geo.fetchDistricts).mockResolvedValue([place('Dhaka')]);
  vi.mocked(geo.fetchUnits).mockResolvedValue([place('Gulshan')]);
  vi.mocked(geo.fetchAreas).mockResolvedValue([
    { ...place('Banani'), postCode: '1213' },
    { ...place('Niketan'), postCode: '1212' },
  ]);
});

describe('HubsView', () => {
  const list = (hubs: Hub[]) => renderWithIntl(<HubsView result={{ ok: true, data: hubs }} />);
  const rows = () => screen.getAllByRole('link', { name: /Stores:/ }).map((row) => row.textContent);

  it('says where each hub is, what it stores and how far it delivers', () => {
    list([hub()]);

    const link = screen.getByRole('link', { name: /Gulshan Hub/ });
    expect(link).toHaveAttribute('href', '/admin/stock/hubs/h1');
    expect(link).toHaveTextContent('DHK-GUL');
    expect(link).toHaveTextContent('House 12, Road 4, Banani, Gulshan, Dhaka, 1213');
    expect(link).toHaveTextContent('Stores: Room temperature, Chilled');
    expect(link).toHaveTextContent('Delivers up to 15 km');
    expect(link).not.toHaveTextContent('not applied');
    expect(link).not.toHaveTextContent('Closed');
    expect(screen.getByText('1 hub')).toBeInTheDocument();
  });

  it('leaves out what an address does not have', () => {
    list([hub({ area: null, postCode: null })]);
    expect(screen.getByText('House 12, Road 4, Gulshan, Dhaka')).toBeInTheDocument();
  });

  it.each([
    [{ serviceRadiusKm: null }, 'No distance limit'],
    [
      { latitude: null, longitude: null },
      'Delivers up to 15 km, not applied until the map location is set',
    ],
  ])('for %j says "%s"', (over, text) => {
    list([hub(over)]);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('lists the open hubs first and marks the closed ones', () => {
    list([
      hub({ id: 'a', nameEn: 'Old Hub', isActive: false }),
      hub({ id: 'b', nameEn: 'New Hub' }),
    ]);

    const [first, second] = rows();
    expect(first).toContain('New Hub');
    expect(first).not.toContain('Closed');
    expect(second).toContain('Old Hub');
    expect(second).toContain('Closed');
    expect(screen.getByText('2 hubs')).toBeInTheDocument();
  });

  it('says there are none, and always offers to add one', () => {
    list([]);

    expect(
      screen.getByText('No hubs yet. Add one before you receive the first delivery.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add a hub' })).toHaveAttribute(
      'href',
      '/admin/stock/hubs/new',
    );
  });

  it('says when they could not be loaded, without a count', () => {
    renderWithIntl(<HubsView result={{ ok: false, status: 503 }} />);

    expect(screen.getByRole('alert')).toHaveTextContent('The hubs could not be loaded just now.');
    expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/admin/stock/hubs',
    );
    expect(screen.queryByText('0 hubs')).not.toBeInTheDocument();
  });

  it('marks its tab', () => {
    list([]);
    const tabs = within(screen.getByRole('navigation', { name: 'Stock pages' }));
    expect(tabs.getByRole('link', { name: 'Hubs' })).toHaveAttribute('aria-current', 'page');
    expect(tabs.getByRole('link', { name: 'Stock' })).toHaveAttribute('href', '/admin/stock');
    expect(tabs.getByRole('link', { name: 'Stock' })).not.toHaveAttribute('aria-current');
  });
});

const submit = async (name: string) => {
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
  return { ...Object.fromEntries(data), storage: data.getAll('storage') };
};

describe('hub form', () => {
  it('starts an edit from what is saved and sends all of it', async () => {
    vi.mocked(actions.updateHubAction).mockResolvedValue(DONE);
    await show(<HubView hub={hub({ nameBn: 'গুলশান হাব' })} />);

    await submit('Save hub');

    expect(sentTo(actions.updateHubAction)).toEqual({
      hubId: 'h1',
      code: 'DHK-GUL',
      nameEn: 'Gulshan Hub',
      nameBn: 'গুলশান হাব',
      division: 'Dhaka',
      district: 'Dhaka',
      unit: 'Gulshan',
      area: 'Banani',
      addressLine: 'House 12, Road 4',
      postCode: '1213',
      storage: ['AMBIENT', 'CHILLED'],
      map: '23.7925, 90.4078',
      radius: '15',
    });
    expect(screen.getByRole('status')).toHaveTextContent('Hub saved.');
    expect(actions.createHubAction).not.toHaveBeenCalled();
  });

  it('starts a new hub empty, at room temperature, and adds it', async () => {
    vi.mocked(actions.createHubAction).mockResolvedValue(refused('Enter a code.'));
    await show(<NewHubView />);

    expect(screen.queryByRole('button', { name: 'Close hub' })).not.toBeInTheDocument();
    await submit('Add hub');

    expect(sentTo(actions.createHubAction)).toEqual({
      code: '',
      nameEn: '',
      nameBn: '',
      division: '',
      addressLine: '',
      postCode: '',
      storage: ['AMBIENT'],
      map: '',
      radius: '',
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a code.');
  });

  it('keeps what was typed when it is refused', async () => {
    vi.mocked(actions.updateHubAction).mockResolvedValue(refused('That code is taken.'));
    await show(<HubView hub={hub()} />);
    await change('Code', 'DHK-UTT');

    await submit('Save hub');

    expect(screen.getByRole('alert')).toHaveTextContent('That code is taken.');
    expect(screen.getByLabelText('Code')).toHaveValue('DHK-UTT');
  });

  it('leaves an emptied field empty', async () => {
    await show(<HubView hub={hub({ latitude: null, longitude: null, serviceRadiusKm: null })} />);
    expect(screen.getByLabelText('Map location (optional)')).toHaveValue('');
    expect(screen.getByLabelText('Delivers up to, in km (optional)')).toHaveValue('');
  });

  it('fills in the post code of the chosen area', async () => {
    await show(<HubView hub={hub()} />);

    await change('Area or union (optional)', 'Niketan');

    expect(screen.getByLabelText('Post code (optional)')).toHaveValue('1212');
  });

  it('points at the place when that is what is missing, and only then', async () => {
    vi.mocked(actions.createHubAction)
      .mockResolvedValueOnce(refused('Enter the hub’s name, up to 120 characters.'))
      .mockResolvedValueOnce(refused('Choose the division, district and upazila or thana.'));
    await show(<NewHubView />);

    await submit('Add hub');
    expect(screen.getByLabelText('Division')).not.toHaveAttribute('aria-invalid');
    await submit('Add hub');

    const division = screen.getByLabelText('Division');
    expect(division).toHaveAttribute('aria-invalid', 'true');
    expect(document.getElementById(division.getAttribute('aria-describedby')!)).toHaveTextContent(
      'Choose the division, district and upazila or thana.',
    );
  });

  it('takes only listed places', async () => {
    await show(<NewHubView />);
    expect(screen.queryByLabelText('My area is not in the list')).not.toBeInTheDocument();
  });
});

describe('closing and opening a hub', () => {
  it('names the hub, says it is open, and leads to its stock', async () => {
    await show(<HubView hub={hub()} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Gulshan Hub' })).toBeInTheDocument();
    expect(screen.getByText('Open')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See its stock' })).toHaveAttribute(
      'href',
      '/admin/stock?hub=h1',
    );
  });

  it('asks before closing, and can be told not to', async () => {
    await show(<HubView hub={hub()} />);

    await submit('Close hub');
    const question = screen.getByRole('group', { name: 'Close Gulshan Hub?' });
    expect(question).toHaveFocus();
    await submit('Keep it open');

    expect(question).not.toBeInTheDocument();
    expect(actions.setHubOpenAction).not.toHaveBeenCalled();
  });

  it('closes it, says so, and then offers to open it again', async () => {
    vi.mocked(actions.setHubOpenAction).mockResolvedValue(DONE);
    const view = await show(<HubView hub={hub()} />);

    await submit('Close hub');
    await submit('Yes, close it');

    expect(sentTo(actions.setHubOpenAction)).toMatchObject({ hubId: 'h1', open: 'false' });
    const said = await screen.findByText('Gulshan Hub is closed.');
    await waitFor(() => expect(said).toHaveFocus());

    view.rerender(<HubView hub={hub({ isActive: false })} />);
    expect(screen.getByText('Gulshan Hub is closed.')).toBeInTheDocument();
    expect(screen.getByText('Closed')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close hub' })).not.toBeInTheDocument();

    vi.mocked(actions.setHubOpenAction).mockClear();
    await submit('Open hub again');
    expect(sentTo(actions.setHubOpenAction)).toMatchObject({ hubId: 'h1', open: 'true' });
    expect(await screen.findByText('Gulshan Hub is open again.')).toBeInTheDocument();
  });

  it('shows why a hub cannot be closed', async () => {
    vi.mocked(actions.setHubOpenAction).mockResolvedValue(refused('It still holds stock.'));
    await show(<HubView hub={hub()} />);

    await submit('Close hub');
    await submit('Yes, close it');

    expect(screen.getByRole('alert')).toHaveTextContent('It still holds stock.');
    expect(screen.queryByText('Gulshan Hub is closed.')).not.toBeInTheDocument();
  });
});
