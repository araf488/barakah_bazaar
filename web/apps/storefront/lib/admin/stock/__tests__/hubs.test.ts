import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse } from '../../../../test/fixtures';

const REDIRECT = new Error('NEXT_REDIRECT');
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn(() => {
    throw REDIRECT;
  }),
}));
vi.mock('../../session', () => ({ staffCaller: vi.fn() }));

const { parseHubForm } = await import('../hubForms');
const { createHubAction, setHubOpenAction, updateHubAction } = await import('../hubActions');
const { hubPath } = await import('../query');
const { parseMapPoint } = await import('../rules');
const { staffCaller } = await import('../../session');
const { refresh } = await import('next/cache');
const { redirect } = await import('next/navigation');

const BASE = 'http://api.internal/api/v1';
const HUBS = `${BASE}/admin/inventory/warehouses`;
const IDLE = { status: 'idle' } as const;

const FIELDS: Record<string, string | string[]> = {
  code: ' dhk-gul ',
  nameEn: 'Gulshan Hub',
  nameBn: 'গুলশান হাব',
  division: 'Dhaka',
  district: 'Dhaka',
  unit: 'Gulshan',
  area: 'Banani',
  addressLine: 'House 12, Road 4',
  postCode: '1213',
  storage: ['FROZEN', 'AMBIENT'],
  map: '23.7925, 90.4078',
  radius: '15',
};
const HUB = {
  code: 'DHK-GUL',
  nameEn: 'Gulshan Hub',
  nameBn: 'গুলশান হাব',
  division: 'Dhaka',
  district: 'Dhaka',
  unit: 'Gulshan',
  area: 'Banani',
  addressLine: 'House 12, Road 4',
  postCode: '1213',
  latitude: 23.7925,
  longitude: 90.4078,
  serviceRadiusKm: 15,
  storageTypes: ['AMBIENT', 'FROZEN'],
};
const form = (over: Record<string, string | string[]> = {}) => {
  const data = new FormData();
  for (const [key, value] of Object.entries({ ...FIELDS, ...over })) {
    for (const one of [value].flat()) data.append(key, one);
  }
  return data;
};

describe('parseHubForm', () => {
  it('reads every field, the code in capitals', () => {
    expect(parseHubForm(form())).toEqual({ ok: true, input: HUB });
  });

  it('sends what was left empty as null, so an edit clears it', () => {
    const empty = { nameBn: '', area: '', postCode: '', map: '', radius: '' };

    expect(parseHubForm(form(empty))).toEqual({
      ok: true,
      input: {
        ...HUB,
        nameBn: null,
        area: null,
        postCode: null,
        latitude: null,
        longitude: null,
        serviceRadiusKm: null,
      },
    });
  });

  const CODE =
    'Enter a code of up to 20 letters and digits, with single hyphens between them, such as DHK-GUL.';
  const NAME = 'Enter the hub’s name, up to 120 characters.';
  const PLACE = 'Choose the division, district and upazila or thana.';
  const LINE = 'Enter the house, road or a landmark, up to 255 characters.';
  const MAP =
    'Enter the map location as latitude, longitude, in Bangladesh, such as 23.7925, 90.4078.';
  const RADIUS = 'Enter the distance in whole kilometres, from 1 to 1,000, or leave it empty.';

  it.each([
    ['code', '', CODE],
    ['code', 'DHK GUL', CODE],
    ['code', 'DHK--GUL', CODE],
    ['code', '-DHK', CODE],
    ['code', 'A'.repeat(21), CODE],
    ['nameEn', ' ', NAME],
    ['nameEn', 'x'.repeat(121), NAME],
    ['nameBn', 'x'.repeat(121), 'The Bangla name can be at most 120 characters.'],
    ['division', '', PLACE],
    ['district', '', PLACE],
    ['unit', '', PLACE],
    ['addressLine', '', LINE],
    ['addressLine', 'x'.repeat(256), LINE],
    ['postCode', '121', 'A post code has four digits.'],
    ['storage', [], 'Choose at least one kind of storage.'],
    ['storage', 'WARM', 'Choose at least one kind of storage.'],
    ['map', 'Gulshan', MAP],
    ['radius', '0', RADIUS],
    ['radius', '1001', RADIUS],
    ['radius', '2.5', RADIUS],
  ])('refuses %s as %j', (field, value, message) => {
    expect(parseHubForm(form({ [field]: value }))).toEqual({ ok: false, message });
  });

  it('takes each limit itself', () => {
    const limits = {
      code: 'A'.repeat(20),
      nameEn: 'x'.repeat(120),
      nameBn: 'x'.repeat(120),
      addressLine: 'x'.repeat(255),
      radius: '1000',
    };
    expect(parseHubForm(form(limits))).toMatchObject({
      ok: true,
      input: { serviceRadiusKm: 1000 },
    });
    expect(parseHubForm(form({ radius: '1' }))).toMatchObject({ input: { serviceRadiusKm: 1 } });
  });

  it('names the first problem in the order of the fields', () => {
    expect(parseHubForm(form({ radius: '0', nameEn: '', postCode: 'x' }))).toEqual({
      ok: false,
      message: NAME,
    });
  });
});

describe('parseMapPoint', () => {
  it.each([
    ['23.7925,90.4078', { latitude: 23.7925, longitude: 90.4078 }],
    ['24 , 91', { latitude: 24, longitude: 91 }],
    ['20.6, 92.3', { latitude: 20.6, longitude: 92.3 }],
    ['26.63, 88.4', { latitude: 26.63, longitude: 88.4 }],
  ])('reads %s', (value, point) => {
    expect(parseMapPoint(value)).toEqual(point);
  });

  it.each([
    ['the pair swapped, a valid point elsewhere', '89.5, 22.8'],
    ['one number', '23.7925'],
    ['a third number', '23.7925, 90.4078, 5'],
    ['too far south', '19.9, 90.4'],
    ['too far north', '27.1, 90.4'],
    ['too far west', '23.7, 87.9'],
    ['too far east', '23.7, 93.1'],
  ])('refuses %s', (_case, value) => {
    expect(parseMapPoint(value)).toBeNull();
  });
});

it('puts a hub’s id into its address safely', () => {
  expect(hubPath('h/1')).toBe('/admin/stock/hubs/h%2F1');
});

describe('actions', () => {
  const fetchMock = vi.fn();
  const sent = () =>
    fetchMock.mock.calls.map(([url, init]) => [
      url,
      init.method,
      init.body === undefined ? undefined : JSON.parse(init.body as string),
    ]);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('WEB_INTERNAL_API_BASE_URL', BASE);
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset().mockImplementation(async () => jsonResponse({ id: 'h9' }));
    vi.mocked(staffCaller).mockResolvedValue({ deviceId: 'd', accessToken: 'at' });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('adds a hub and opens its page', async () => {
    await expect(createHubAction(IDLE, form())).rejects.toBe(REDIRECT);

    expect(sent()).toEqual([[HUBS, 'POST', HUB]]);
    expect(redirect).toHaveBeenCalledWith('/admin/stock/hubs/h9');
  });

  it('saves an edit and redraws the page', async () => {
    await expect(updateHubAction(IDLE, form({ hubId: 'h/1' }))).resolves.toMatchObject({
      status: 'done',
    });

    expect(sent()).toEqual([[`${HUBS}/h%2F1`, 'PATCH', HUB]]);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['false', 'deactivate'],
    ['true', 'reactivate'],
  ])('with open=%s calls %s', async (open, route) => {
    await expect(setHubOpenAction(IDLE, form({ hubId: 'h/1', open }))).resolves.toMatchObject({
      status: 'done',
    });

    expect(sent()).toEqual([[`${HUBS}/h%2F1/${route}`, 'PATCH', undefined]]);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  const INVALID = 'Something in the form is not right. Reload the page and try again.';
  it.each([
    ['createHubAction', createHubAction, { postCode: 'x' }, 'A post code has four digits.'],
    ['updateHubAction', updateHubAction, { hubId: 'h1', radius: '0' }, /^Enter the distance/],
    ['updateHubAction', updateHubAction, { hubId: '' }, INVALID],
    ['setHubOpenAction', setHubOpenAction, { hubId: '', open: 'true' }, INVALID],
    ['setHubOpenAction', setHubOpenAction, { hubId: 'h1', open: 'maybe' }, INVALID],
  ])('%s sends nothing for a form with %j', async (_name, action, over, message) => {
    const state = await action(IDLE, form(over));

    expect(state).toMatchObject({
      status: 'error',
      message: typeof message === 'string' ? message : expect.stringMatching(message),
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe.each([
    ['createHubAction', createHubAction],
    ['updateHubAction', updateHubAction],
    ['setHubOpenAction', setHubOpenAction],
  ])('%s', (_name, action) => {
    const good = () => form({ hubId: 'h1', open: 'false' });

    it('asks to sign in again when the session has ended', async () => {
      vi.mocked(staffCaller).mockResolvedValue(null);

      await expect(action(IDLE, good())).resolves.toMatchObject({
        message: 'Your session has ended. Sign in again to continue.',
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([
      [400, 'Kaliganj is not an upazila or thana of Dhaka.'],
      [409, 'A warehouse with the code "DHK-GUL" already exists.'],
    ])('keeps the reason of a %i', async (status, message) => {
      fetchMock.mockImplementation(async () => jsonResponse({ message }, status));

      await expect(action(IDLE, good())).resolves.toMatchObject({ status: 'error', message });
      expect(refresh).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
    });

    it('says when the API cannot be reached', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      fetchMock.mockRejectedValue(new Error('offline'));

      await expect(action(IDLE, good())).resolves.toMatchObject({
        message: 'The server cannot be reached right now. Try again in a moment.',
      });
    });
  });
});
