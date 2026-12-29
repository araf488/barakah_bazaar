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

const { listSlots, listZones } = await import('../api');
const {
  createSlotAction,
  createZoneAction,
  makeDefaultZoneAction,
  switchSlotAction,
  switchZoneAction,
  updateSlotAction,
  updateZoneAction,
} = await import('../actions');
const { parseSlotEditForm, parseSlotForm, parseZoneForm } = await import('../forms');
const { closesText, daysText, feeText, placesText, placeText, slotTime } =
  await import('../format');
const { newSlotHref, parseSlotHub, slotPath, zonePath } = await import('../query');
const { comparePlaces, endTimeToMinute, minuteToTime, parsePlaceKey, placeKey, timeToMinute } =
  await import('../rules');
const { staffCaller } = await import('../../session');
const { refresh } = await import('next/cache');
const { redirect } = await import('next/navigation');

const BASE = 'http://api.internal/api/v1';
const ZONES = `${BASE}/admin/delivery/zones`;
const SLOTS = `${ZONES}/slots`;
const IDLE = { status: 'idle' } as const;
const INVALID = 'Something in the form is not right. Reload the page and try again.';

const GULSHAN = { division: 'Dhaka', district: 'Dhaka', unit: 'Gulshan' };
const GAZIPUR = { division: 'Dhaka', district: 'Gazipur', unit: null };
const SYLHET = { division: 'Sylhet', district: null, unit: null };

type Fields = Record<string, string | string[]>;
const formOf = (fields: Fields) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    for (const one of [value].flat()) data.append(key, one);
  }
  return data;
};

const ZONE_FIELDS: Fields = {
  nameEn: ' Inner Dhaka ',
  nameBn: 'ঢাকা',
  fee: '60',
  freeFrom: '1500.50',
  place: ['["Dhaka","Dhaka","Gulshan"]', '["Sylhet",null,null]'],
};
const ZONE = {
  nameEn: 'Inner Dhaka',
  nameBn: 'ঢাকা',
  feePoysha: 6000,
  freeAbovePoysha: 150050,
  rules: [GULSHAN, SYLHET],
};
const zoneForm = (over: Fields = {}) => formOf({ ...ZONE_FIELDS, ...over });

const SLOT_FIELDS: Fields = {
  nameEn: ' Morning ',
  nameBn: 'সকাল',
  hub: 'h1',
  start: '09:00',
  end: '11:30',
  day: ['6', '0'],
  capacity: '20',
  cutoff: '60',
  cold: 'on',
};
const SLOT = {
  warehouseId: 'h1',
  labelEn: 'Morning',
  labelBn: 'সকাল',
  startMinute: 540,
  endMinute: 690,
  daysOfWeek: [0, 6],
  capacity: 20,
  cutoffMinutes: 60,
  supportsPerishable: true,
};
const slotForm = (over: Fields = {}, without: string[] = []) =>
  formOf(
    Object.fromEntries(
      Object.entries({ ...SLOT_FIELDS, ...over }).filter(([key]) => !without.includes(key)),
    ),
  );

describe('places', () => {
  it.each([GULSHAN, GAZIPUR, SYLHET])('reads back the key of %j', (place) => {
    expect(parsePlaceKey(placeKey(place))).toEqual(place);
  });

  it.each([
    '',
    'Dhaka',
    '"Dhaka"',
    '{}',
    '[]',
    '[""]',
    '["Dhaka"]',
    '["Dhaka","",null]',
    '["Dhaka",1,null]',
    '["Dhaka","Dhaka",1]',
    '["Dhaka","Dhaka",""]',
  ])('takes %j for no place', (key) => {
    expect(parsePlaceKey(key)).toBeNull();
  });

  it('names a thana with its district, and a wider place as all of it', () => {
    expect([GULSHAN, GAZIPUR, SYLHET].map(placeText)).toEqual([
      'Gulshan, Dhaka',
      'All of Gazipur district',
      'All of Sylhet division',
    ]);
  });

  it('orders them by division, then district, the whole of one before its parts', () => {
    const wholeDhaka = { division: 'Dhaka', district: 'Dhaka', unit: null };
    expect([SYLHET, GAZIPUR, GULSHAN, wholeDhaka].sort(comparePlaces)).toEqual([
      wholeDhaka,
      GULSHAN,
      GAZIPUR,
      SYLHET,
    ]);
  });

  it('names three in a list, and counts the rest', () => {
    const savar = { division: 'Dhaka', district: 'Dhaka', unit: 'Savar' };
    expect(placesText([SYLHET, GULSHAN])).toBe('Gulshan, Dhaka; All of Sylhet division');
    expect(placesText([SYLHET, GULSHAN, savar])).toBe(
      'Gulshan, Dhaka; Savar, Dhaka; All of Sylhet division',
    );
    expect(placesText([SYLHET, GAZIPUR, GULSHAN, savar])).toBe(
      'Gulshan, Dhaka; Savar, Dhaka; All of Gazipur district and 1 more',
    );
  });
});

describe('what a row says', () => {
  it.each([
    [{ feePoysha: 6000, freeAbovePoysha: 150000 }, ['৳60.00 delivery', 'Free from ৳1,500.00']],
    [{ feePoysha: 13000, freeAbovePoysha: null }, ['৳130.00 delivery', 'Never free']],
    [{ feePoysha: 0, freeAbovePoysha: 150000 }, ['Free delivery']],
  ])('puts the fee %j into words', (fee, words) => {
    expect(feeText(fee)).toEqual(words);
  });

  it('puts days, times and the closing time into words', () => {
    expect(daysText([0, 1, 2, 3, 4, 5, 6])).toBe('Every day');
    expect(daysText([6, 0, 5])).toBe('Sun, Fri, Sat');
    expect(slotTime({ startMinute: 540, endMinute: 690 })).toBe('9 am to 11:30 am');
    expect(slotTime({ startMinute: 1200, endMinute: 1440 })).toBe('8 pm to 12 am');
    expect(closesText(0)).toBe('Ordering stays open until it starts');
    expect(closesText(90)).toBe('Ordering closes 1 h 30 min before it starts');
  });
});

describe('times of day', () => {
  it.each([
    ['00:00', 0],
    ['09:05', 545],
    ['23:59', 1439],
  ])('reads %s', (value, minute) => {
    expect(timeToMinute(value)).toBe(minute);
    expect(minuteToTime(minute)).toBe(value);
  });

  it.each(['', '9:00', '24:00', '12:60', 'noon', '09:00:00'])('takes %j for no time', (value) => {
    expect(timeToMinute(value)).toBeNull();
    expect(endTimeToMinute(value)).toBeNull();
  });

  it('takes midnight for the end of the day where a slot ends', () => {
    expect(endTimeToMinute('00:00')).toBe(1440);
    expect(endTimeToMinute('11:00')).toBe(660);
    expect(minuteToTime(1440)).toBe('00:00');
  });
});

describe('addresses', () => {
  it('puts ids into them safely', () => {
    expect(zonePath('z/1')).toBe('/admin/delivery/z%2F1');
    expect(slotPath('s/1')).toBe('/admin/delivery/slots/s%2F1');
  });

  it('carries the hub a new slot is for', () => {
    expect(newSlotHref()).toBe('/admin/delivery/slots/new');
    expect(newSlotHref('h&1')).toBe('/admin/delivery/slots/new?hub=h%261');
    expect(parseSlotHub({ hub: 'h1' })).toBe('h1');
    expect(parseSlotHub({ hub: ['h1', 'h2'] })).toBe('h1');
    expect(parseSlotHub({ hub: '' })).toBeUndefined();
    expect(parseSlotHub(undefined)).toBeUndefined();
  });
});

describe('zone form', () => {
  const NAME = 'Enter the zone’s name, up to 80 characters.';
  const FEE =
    'Enter the delivery fee in taka, up to 1,000,000, such as 60. Enter 0 for free delivery.';
  const FREE =
    'Enter the basket amount in taka, more than 0 and up to 1,000,000, such as 1500, or leave it empty.';

  it('reads the name, the fee and every place', () => {
    expect(parseZoneForm(zoneForm())).toEqual({ ok: true, input: ZONE });
  });

  it('sends what was left empty as null, and no places as none', () => {
    expect(parseZoneForm(zoneForm({ nameBn: '', freeFrom: '', place: [] }))).toEqual({
      ok: true,
      input: { ...ZONE, nameBn: null, freeAbovePoysha: null, rules: [] },
    });
  });

  it.each([
    ['nameEn', ' ', NAME],
    ['nameEn', 'x'.repeat(81), NAME],
    ['nameBn', 'x'.repeat(81), 'The Bangla name can be at most 80 characters.'],
    ['fee', '', FEE],
    ['fee', '-1', FEE],
    ['fee', '1000000.01', FEE],
    ['freeFrom', '0', FREE],
    ['freeFrom', 'lots', FREE],
    ['freeFrom', '1000000.01', FREE],
    ['place', ['["Dhaka",null,null]', 'Dhaka'], INVALID],
    [
      'notAdded',
      'Banani, Dhaka',
      'Banani, Dhaka is chosen but not added. Press “Add place”, or set the division back to “Choose”.',
    ],
  ])('refuses %s as %j', (field, value, message) => {
    expect(parseZoneForm(zoneForm({ [field]: value }))).toEqual({ ok: false, message });
  });

  it('takes each limit itself', () => {
    const limits = {
      nameEn: 'x'.repeat(80),
      nameBn: 'x'.repeat(80),
      fee: '0',
      freeFrom: '1000000',
    };
    expect(parseZoneForm(zoneForm(limits))).toMatchObject({
      ok: true,
      input: { feePoysha: 0, freeAbovePoysha: 100_000_000 },
    });
    expect(parseZoneForm(zoneForm({ fee: '1000000', freeFrom: '0.01' }))).toMatchObject({
      input: { feePoysha: 100_000_000, freeAbovePoysha: 1 },
    });
  });

  it('names the first problem in the order of the fields', () => {
    expect(parseZoneForm(zoneForm({ notAdded: 'x', freeFrom: '0', fee: '' }))).toEqual({
      ok: false,
      message: FEE,
    });
  });
});

describe('slot form', () => {
  const NAME = 'Enter the slot’s name, up to 80 characters.';
  const TIMES = 'Enter when the slot starts and when it ends.';
  const AFTER = 'The slot must end after it starts.';
  const CAPACITY = 'Enter how many orders it can take in a day, from 1 to 10,000.';
  const CUTOFF = 'Enter the minutes as a whole number, such as 60, or 0.';

  it('reads every field, the days in the order of the week', () => {
    expect(parseSlotForm(slotForm())).toEqual({ ok: true, input: SLOT });
  });

  it('reads no cold transport from an empty box, and an empty Bangla name as null', () => {
    expect(parseSlotForm(slotForm({ nameBn: '' }, ['cold']))).toEqual({
      ok: true,
      input: { ...SLOT, labelBn: null, supportsPerishable: false },
    });
  });

  it.each([
    ['nameEn', '', NAME],
    ['nameEn', 'x'.repeat(81), NAME],
    ['nameBn', 'x'.repeat(81), 'The Bangla name can be at most 80 characters.'],
    ['hub', '', 'Choose the hub.'],
    ['start', '', TIMES],
    ['end', '', TIMES],
    ['end', '09:00', AFTER],
    ['end', '08:00', AFTER],
    ['day', [], 'Choose at least one day.'],
    ['day', '7', 'Choose at least one day.'],
    ['capacity', '0', CAPACITY],
    ['capacity', '10001', CAPACITY],
    ['capacity', '2.5', CAPACITY],
    ['cutoff', '', CUTOFF],
    ['cutoff', '-5', CUTOFF],
    [
      'cutoff',
      '541',
      'Ordering would close before the day of the slot begins, so nobody could choose it on the day. Enter fewer minutes.',
    ],
  ])('refuses %s as %j', (field, value, message) => {
    expect(parseSlotForm(slotForm({ [field]: value }))).toEqual({ ok: false, message });
  });

  it('takes each limit itself, and a slot that ends at midnight', () => {
    expect(
      parseSlotForm(slotForm({ capacity: '10000', cutoff: '540', end: '00:00' })),
    ).toMatchObject({ ok: true, input: { capacity: 10000, cutoffMinutes: 540, endMinute: 1440 } });
    expect(parseSlotForm(slotForm({ capacity: '1', cutoff: '0' }))).toMatchObject({
      input: { capacity: 1, cutoffMinutes: 0 },
    });
  });

  it('names the first problem in the order of the fields', () => {
    expect(parseSlotForm(slotForm({ capacity: '0', start: '', nameEn: 'x' }))).toEqual({
      ok: false,
      message: TIMES,
    });
  });

  describe('of a slot with open orders', () => {
    const PROMISED = ['hub', 'start', 'end', 'day'];
    const terms = {
      labelEn: 'Morning',
      labelBn: 'সকাল',
      capacity: 20,
      cutoffMinutes: 60,
    };
    const promised = (over: Fields = {}, without: string[] = []) =>
      slotForm({ id: 's1', promised: 'true', ...over }, [...PROMISED, ...without]);

    it('leaves out what they were promised, and cold transport that was not added', () => {
      expect(parseSlotEditForm(promised({}, ['cold']))).toEqual({
        ok: true,
        input: ['s1', terms],
      });
    });

    it('can add cold transport', () => {
      expect(parseSlotEditForm(promised())).toEqual({
        ok: true,
        input: ['s1', { ...terms, supportsPerishable: true }],
      });
    });

    it.each([
      ['nameEn', '', NAME],
      ['capacity', '0', CAPACITY],
      ['cutoff', 'x', CUTOFF],
    ])('still refuses %s as %j', (field, value, message) => {
      expect(parseSlotEditForm(promised({ [field]: value }))).toEqual({ ok: false, message });
    });
  });
});

describe('calls', () => {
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
    fetchMock.mockReset().mockImplementation(async () => jsonResponse({ id: 'n9' }));
    vi.mocked(staffCaller).mockResolvedValue({ deviceId: 'd', accessToken: 'at' });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('reads every zone and every slot', async () => {
    fetchMock.mockImplementation(async () => jsonResponse([{ id: 'x' }]));

    expect(await listZones()).toEqual({ ok: true, data: [{ id: 'x' }] });
    expect(await listSlots()).toEqual({ ok: true, data: [{ id: 'x' }] });

    expect(sent()).toEqual([
      [ZONES, 'GET', undefined],
      [SLOTS, 'GET', undefined],
    ]);
  });

  it('adds a zone or a slot and opens its page', async () => {
    await expect(createZoneAction(IDLE, zoneForm())).rejects.toBe(REDIRECT);
    await expect(createSlotAction(IDLE, slotForm())).rejects.toBe(REDIRECT);

    expect(sent()).toEqual([
      [ZONES, 'POST', ZONE],
      [SLOTS, 'POST', SLOT],
    ]);
    expect(vi.mocked(redirect).mock.calls).toEqual([
      ['/admin/delivery/n9'],
      ['/admin/delivery/slots/n9'],
    ]);
  });

  it.each([
    ['a zone', updateZoneAction, zoneForm({ id: 'x/1' }), `${ZONES}/x%2F1`, ZONE],
    [
      'a zone off',
      switchZoneAction,
      formOf({ id: 'x/1', on: 'false' }),
      `${ZONES}/x%2F1`,
      { isActive: false },
    ],
    [
      'a zone on',
      switchZoneAction,
      formOf({ id: 'x/1', on: 'true' }),
      `${ZONES}/x%2F1`,
      { isActive: true },
    ],
    [
      'the default',
      makeDefaultZoneAction,
      formOf({ id: 'x/1' }),
      `${ZONES}/x%2F1`,
      { isDefault: true },
    ],
    ['a slot', updateSlotAction, slotForm({ id: 'x/1' }), `${SLOTS}/x%2F1`, SLOT],
    [
      'a slot off',
      switchSlotAction,
      formOf({ id: 'x/1', on: 'false' }),
      `${SLOTS}/x%2F1`,
      { isActive: false },
    ],
  ])('changes %s, sending only that, and redraws the page', async (_n, action, form, url, body) => {
    await expect(action(IDLE, form)).resolves.toMatchObject({ status: 'done' });

    expect(sent()).toEqual([[url, 'PATCH', body]]);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['createZoneAction', createZoneAction, zoneForm({ fee: '' }), /^Enter the delivery fee/],
    ['updateZoneAction', updateZoneAction, zoneForm({ id: '' }), INVALID],
    ['switchZoneAction', switchZoneAction, formOf({ id: 'z1', on: 'maybe' }), INVALID],
    ['switchZoneAction', switchZoneAction, formOf({ on: 'true' }), INVALID],
    ['makeDefaultZoneAction', makeDefaultZoneAction, formOf({}), INVALID],
    ['createSlotAction', createSlotAction, slotForm({ hub: '' }), 'Choose the hub.'],
    ['updateSlotAction', updateSlotAction, slotForm({ id: '' }), INVALID],
    ['switchSlotAction', switchSlotAction, formOf({ id: 's1' }), INVALID],
  ])('%s sends nothing for a form it cannot read', async (_name, action, form, message) => {
    const state = await action(IDLE, form);

    expect(state).toMatchObject({
      status: 'error',
      message: typeof message === 'string' ? message : expect.stringMatching(message),
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('keeps the API’s words when it refuses, and redraws nothing', async () => {
    const message = 'That place already belongs to another delivery zone.';
    fetchMock.mockImplementation(async () => jsonResponse({ message }, 409));

    expect(await updateZoneAction(IDLE, zoneForm({ id: 'z1' }))).toMatchObject({
      status: 'error',
      message,
    });
    expect(await createZoneAction(IDLE, zoneForm())).toMatchObject({ status: 'error', message });
    expect(refresh).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });
});
