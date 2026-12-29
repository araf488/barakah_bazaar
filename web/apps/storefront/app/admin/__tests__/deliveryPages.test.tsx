import type { ReactElement, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const NOT_FOUND = new Error('NEXT_NOT_FOUND');

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw NOT_FOUND;
  }),
}));
vi.mock('../../../lib/admin/session', () => ({ requireStaff: vi.fn() }));
vi.mock('../../../lib/admin/delivery/actions', () => ({}));
vi.mock('../../../lib/admin/delivery/api', () => ({ listZones: vi.fn(), listSlots: vi.fn() }));
vi.mock('../../../lib/admin/stock/api', () => ({ listHubs: vi.fn() }));

const { default: ZonesPage } = await import('../(portal)/delivery/page');
const { default: NewZonePage } = await import('../(portal)/delivery/new/page');
const { default: ZonePage, generateMetadata: zoneMetadata } =
  await import('../(portal)/delivery/[id]/page');
const { default: SlotsPage } = await import('../(portal)/delivery/slots/page');
const { default: NewSlotPage } = await import('../(portal)/delivery/slots/new/page');
const { default: SlotPage, generateMetadata: slotMetadata } =
  await import('../(portal)/delivery/slots/[id]/page');
const { ZonesView } = await import('../../../components/admin/delivery/ZonesView');
const { NewZoneView, ZoneView } = await import('../../../components/admin/delivery/ZoneView');
const { SlotsView } = await import('../../../components/admin/delivery/SlotsView');
const { NewSlotView, SlotView } = await import('../../../components/admin/delivery/SlotView');
const { requireStaff } = await import('../../../lib/admin/session');
const { listSlots, listZones } = await import('../../../lib/admin/delivery/api');
const { listHubs } = await import('../../../lib/admin/stock/api');

type AnyElement = ReactElement<{ children?: ReactNode; [prop: string]: unknown }>;
const ROLES = ['SUPER_ADMIN', 'OPS'];
const FAILED = { ok: false as const, status: 503 };
const loaded = (...data: object[]) => ({ ok: true as const, data: data as never });
const ZONE = { id: 'z1', nameEn: 'Inner Dhaka' };
const OTHER = { id: 'z2', nameEn: 'Outer' };
const SLOT = { id: 's1', labelEn: 'Morning' };
const HUB = { id: 'h1' };
const at = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireStaff).mockResolvedValue({ id: 'me', role: 'OPS' } as never);
  vi.mocked(listZones).mockResolvedValue(loaded(ZONE, OTHER));
  vi.mocked(listSlots).mockResolvedValue(loaded(SLOT));
  vi.mocked(listHubs).mockResolvedValue(loaded(HUB));
});

it.each([
  ['zones', () => ZonesPage(), '/admin/delivery'],
  ['new zone', () => NewZonePage(), '/admin/delivery/new'],
  ['zone', () => ZonePage(at('z1')), '/admin/delivery/z1'],
  ['slots', () => SlotsPage(), '/admin/delivery/slots'],
  [
    'new slot',
    () => NewSlotPage({ searchParams: Promise.resolve({ hub: 'h1' }) }),
    '/admin/delivery/slots/new?hub=h1',
  ],
  ['slot', () => SlotPage(at('s1')), '/admin/delivery/slots/s1'],
])('gates the %s page for super admins and operations, returning to it', async (_n, page, path) => {
  await page();
  expect(requireStaff).toHaveBeenCalledWith(path, ROLES);
});

it.each([
  ['zones', () => ZonesPage()],
  ['new zone', () => NewZonePage()],
  ['zone', () => ZonePage(at('z1'))],
  ['slots', () => SlotsPage()],
  ['new slot', () => NewSlotPage({})],
  ['slot', () => SlotPage(at('s1'))],
])('reads nothing for the %s page until the gate lets them in', async (_name, page) => {
  const refused = new Error('NEXT_REDIRECT');
  vi.mocked(requireStaff).mockRejectedValue(refused);

  await expect(page()).rejects.toBe(refused);

  for (const read of [listZones, listSlots, listHubs]) {
    expect(read).not.toHaveBeenCalled();
  }
});

it('draws the lists with what was read, failed or not', async () => {
  vi.mocked(listZones).mockResolvedValue(FAILED);

  const zones = (await ZonesPage()) as AnyElement;
  const slots = (await SlotsPage()) as AnyElement;

  expect(zones.type).toBe(ZonesView);
  expect(zones.props).toEqual({ result: FAILED });
  expect(slots.type).toBe(SlotsView);
  expect(slots.props).toEqual({ slots: loaded(SLOT), hubs: loaded(HUB) });
});

it('gives the blank forms what they check against', async () => {
  const zone = (await NewZonePage()) as AnyElement;
  const slot = (await NewSlotPage({ searchParams: Promise.resolve({ hub: 'h1' }) })) as AnyElement;

  expect(zone.type).toBe(NewZoneView);
  expect(zone.props).toEqual({ others: [ZONE, OTHER] });
  expect(slot.type).toBe(NewSlotView);
  expect(slot.props).toEqual({ hubs: [HUB], hubId: 'h1' });
});

describe('one zone', () => {
  it('is drawn with the other zones, and titled with its name', async () => {
    const page = (await ZonePage(at('z1'))) as AnyElement;

    expect(page.type).toBe(ZoneView);
    expect(page.props).toEqual({ zone: ZONE, others: [OTHER] });
    expect(await zoneMetadata(at('z1'))).toEqual({ title: 'Inner Dhaka' });
  });

  it('is the portal’s 404 when there is none', async () => {
    await expect(ZonePage(at('z7'))).rejects.toBe(NOT_FOUND);
    expect(await zoneMetadata(at('z7'))).toEqual({});
  });
});

describe('one slot', () => {
  it('is drawn with the hubs, and titled with its name', async () => {
    const page = (await SlotPage(at('s1'))) as AnyElement;

    expect(page.type).toBe(SlotView);
    expect(page.props).toEqual({ slot: SLOT, hubs: [HUB] });
    expect(await slotMetadata(at('s1'))).toEqual({ title: 'Morning' });
  });

  it('is the portal’s 404 when there is none', async () => {
    await expect(SlotPage(at('s7'))).rejects.toBe(NOT_FOUND);
    expect(await slotMetadata(at('s7'))).toEqual({});
  });
});

it.each([
  ['new zone', listZones, () => NewZonePage(), 'The delivery zones could not be loaded just now.'],
  ['zone', listZones, () => ZonePage(at('z1')), 'This zone could not be loaded just now.'],
  ['new slot', listHubs, () => NewSlotPage({}), 'The delivery slots could not be loaded just now.'],
  ['slot', listSlots, () => SlotPage(at('s1')), 'This slot could not be loaded just now.'],
  ['slot', listHubs, () => SlotPage(at('s1')), 'This slot could not be loaded just now.'],
])(
  'says when the %s page could not be read, rather than 404',
  async (_name, read, page, message) => {
    vi.mocked(read).mockResolvedValue(FAILED);
    expect(((await page()) as AnyElement).props).toEqual({ message });
  },
);
