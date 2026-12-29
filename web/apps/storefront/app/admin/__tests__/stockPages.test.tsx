import type { ReactElement, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { hub } from '../../../components/admin/stock/__tests__/fixtures';

const NOT_FOUND = new Error('NEXT_NOT_FOUND');

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw NOT_FOUND;
  }),
}));
vi.mock('../../../lib/admin/session', () => ({ requireStaff: vi.fn() }));
vi.mock('../../../lib/admin/stock/api', () => ({
  listStock: vi.fn(),
  listHubs: vi.fn(),
  getProductStock: vi.fn(),
  listBatches: vi.fn(),
  listStockChanges: vi.fn(),
  searchPacks: vi.fn(),
}));
vi.mock('../../../lib/admin/stock/actions', () => ({}));
vi.mock('../../../lib/admin/stock/hubActions', () => ({}));

const { default: StockPage, metadata } = await import('../(portal)/stock/page');
const { default: ProductStockPage, generateMetadata } =
  await import('../(portal)/stock/[productId]/page');
const { default: ReceivePage, metadata: receiveMetadata } =
  await import('../(portal)/stock/receive/page');
const { default: HubsPage, metadata: hubsMetadata } = await import('../(portal)/stock/hubs/page');
const { default: NewHubPage, metadata: newHubMetadata } =
  await import('../(portal)/stock/hubs/new/page');
const { default: HubPage, generateMetadata: hubMetadata } =
  await import('../(portal)/stock/hubs/[hubId]/page');
const { HubsView } = await import('../../../components/admin/stock/HubsView');
const { HubView, NewHubView } = await import('../../../components/admin/stock/HubView');
const { ReceiveProductView, ReceiveSearchView } =
  await import('../../../components/admin/stock/ReceiveView');
const { StockView } = await import('../../../components/admin/stock/StockView');
const { ProductStockView } = await import('../../../components/admin/stock/ProductStockView');
const { requireStaff } = await import('../../../lib/admin/session');
const api = await import('../../../lib/admin/stock/api');

type AnyElement = ReactElement<{ children?: ReactNode; [prop: string]: unknown }>;
const ROLES = ['SUPER_ADMIN', 'WAREHOUSE'];
const search = (values: Record<string, string>) => ({ searchParams: Promise.resolve(values) });
const LIST = { ok: true as const, data: { items: [] } as never };
const HUBS = [hub()];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireStaff).mockResolvedValue({ role: 'WAREHOUSE' } as never);
  vi.mocked(api.listStock).mockResolvedValue(LIST);
  vi.mocked(api.listHubs).mockResolvedValue({ ok: true, data: HUBS });
});

describe('stock page', () => {
  it('is gated to the stock roles, returning to the filtered list', async () => {
    const page = (await StockPage(
      search({ show: 'low', search: 'ajwa', page: '2' }),
    )) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith('/admin/stock?show=low&search=ajwa&page=2', ROLES);
    expect(api.listStock).toHaveBeenCalledWith({ page: 2, show: 'low', search: 'ajwa' });
    expect(page.type).toBe(StockView);
    expect(page.props.result).toBe(LIST);
    expect(page.props.hubs).toEqual(HUBS);
  });

  it('asks for nothing when the role is refused', async () => {
    vi.mocked(requireStaff).mockRejectedValue(NOT_FOUND);

    await expect(StockPage({})).rejects.toBe(NOT_FOUND);
    expect(api.listStock).not.toHaveBeenCalled();
  });

  it('still lists stock when the hubs cannot be loaded', async () => {
    vi.mocked(api.listHubs).mockResolvedValue({ ok: false, status: 503 });

    const page = (await StockPage({})) as AnyElement;

    expect(page.props.hubs).toEqual([]);
    expect(page.props.result).toBe(LIST);
  });

  it('titles the tab Stock', () => {
    expect(metadata).toEqual({ title: 'Stock' });
  });
});

describe('product stock page', () => {
  const props = (values: Record<string, string> = {}) => ({
    params: Promise.resolve({ productId: 'p1' }),
    ...search(values),
  });
  const PRODUCT = { ok: true as const, data: { productId: 'p1', nameEn: 'Ajwa Dates' } as never };
  const BATCHES = { ok: true as const, data: { items: ['b'] } as never };
  const CHANGES = { ok: false as const, status: 503 };

  beforeEach(() => {
    vi.mocked(api.getProductStock).mockResolvedValue(PRODUCT);
    vi.mocked(api.listBatches).mockResolvedValue(BATCHES);
    vi.mocked(api.listStockChanges).mockResolvedValue(CHANGES);
  });

  it('is gated to the stock roles and loads the product with both lists', async () => {
    const page = (await ProductStockPage(
      props({ batches: 'empty', batchPage: '2', historyPage: '3' }),
    )) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith(
      '/admin/stock/p1?batches=empty&batchPage=2&historyPage=3',
      ROLES,
    );
    expect(api.listBatches).toHaveBeenCalledWith('p1', 'empty', 2);
    expect(api.listStockChanges).toHaveBeenCalledWith('p1', 3);
    expect(page.type).toBe(ProductStockView);
    expect(page.props).toEqual({
      product: PRODUCT.data,
      hubs: HUBS,
      query: { batches: 'empty', batchPage: 2, historyPage: 3 },
      batches: BATCHES,
      changes: CHANGES,
      role: 'WAREHOUSE',
    });
  });

  it('still shows the product when the hubs cannot be loaded', async () => {
    vi.mocked(api.listHubs).mockResolvedValue({ ok: false, status: 503 });

    const page = (await ProductStockPage(props())) as AnyElement;

    expect(page.props.hubs).toEqual([]);
  });

  it.each([404, 400])('is the portal’s 404 when the API answers %i', async (status) => {
    vi.mocked(api.getProductStock).mockResolvedValue({ ok: false, status });

    await expect(ProductStockPage(props())).rejects.toBe(NOT_FOUND);
  });

  it('shows an error alert, not a 404, when the API is down', async () => {
    vi.mocked(api.getProductStock).mockResolvedValue({ ok: false, status: 503 });

    const page = (await ProductStockPage(props())) as AnyElement;

    expect(page.props.role).toBe('alert');
    expect(page.props.children).toBe('This product’s stock could not be loaded just now.');
  });

  it('titles the tab with the product, or not at all when it cannot be loaded', async () => {
    await expect(generateMetadata(props())).resolves.toEqual({ title: 'Ajwa Dates' });
    vi.mocked(api.getProductStock).mockResolvedValue({ ok: false, status: 404 });
    await expect(generateMetadata(props())).resolves.toEqual({});
  });
});

describe('receive page', () => {
  const PRODUCT = { ok: true as const, data: { productId: 'p1', nameEn: 'Ajwa Dates' } as never };
  const FOUND = { ok: true as const, data: [] };

  it('is gated to the stock roles and starts with an empty search', async () => {
    const page = (await ReceivePage({})) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith('/admin/stock/receive', ROLES);
    expect(page.type).toBe(ReceiveSearchView);
    expect(page.props.result).toBeNull();
    expect(api.searchPacks).not.toHaveBeenCalled();
  });

  it('searches for what was typed', async () => {
    vi.mocked(api.searchPacks).mockResolvedValue(FOUND);

    const page = (await ReceivePage(search({ search: 'ajwa' }))) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith('/admin/stock/receive?search=ajwa', ROLES);
    expect(api.searchPacks).toHaveBeenCalledWith('ajwa');
    expect(page.props).toMatchObject({ search: 'ajwa', result: FOUND });
  });

  it('opens the form for a chosen product, a new one for each pack', async () => {
    vi.mocked(api.getProductStock).mockResolvedValue(PRODUCT);

    const page = (await ReceivePage(search({ product: 'p1', pack: 'v1' }))) as AnyElement;
    const other = (await ReceivePage(search({ product: 'p1', pack: 'v2' }))) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith('/admin/stock/receive?product=p1&pack=v1', ROLES);
    expect(page.type).toBe(ReceiveProductView);
    expect(page.props).toMatchObject({
      product: PRODUCT.data,
      pack: 'v1',
      hubs: { ok: true, data: HUBS },
    });
    expect(page.key).not.toBe(other.key);
  });

  it.each([404, 400])('is the portal’s 404 when the API answers %i', async (status) => {
    vi.mocked(api.getProductStock).mockResolvedValue({ ok: false, status });

    await expect(ReceivePage(search({ product: 'nope' }))).rejects.toBe(NOT_FOUND);
  });

  it('shows an error alert when the product cannot be loaded', async () => {
    vi.mocked(api.getProductStock).mockResolvedValue({ ok: false, status: 503 });

    const page = (await ReceivePage(search({ product: 'p1' }))) as AnyElement;

    expect(page.props.role).toBe('alert');
    expect(page.props.children).toBe('This product could not be loaded just now.');
  });

  it('titles the tab', () => {
    expect(receiveMetadata).toEqual({ title: 'Receive a delivery' });
  });
});

describe('hub pages', () => {
  const props = (hubId: string) => ({ params: Promise.resolve({ hubId }) });

  it('lists every hub for the stock roles', async () => {
    const page = (await HubsPage()) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith('/admin/stock/hubs', ROLES);
    expect(page.type).toBe(HubsView);
    expect(page.props.result).toEqual({ ok: true, data: HUBS });
    expect(hubsMetadata).toEqual({ title: 'Hubs' });
  });

  it('opens an empty form for a new one', async () => {
    const page = (await NewHubPage()) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith('/admin/stock/hubs/new', ROLES);
    expect(page.type).toBe(NewHubView);
    expect(newHubMetadata).toEqual({ title: 'Add a hub' });
  });

  it('opens one by its id, closed or not', async () => {
    const closed = hub({ id: 'h2', nameEn: 'Old Town Hub', isActive: false });
    vi.mocked(api.listHubs).mockResolvedValue({ ok: true, data: [hub(), closed] });

    const page = (await HubPage(props('h2'))) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith('/admin/stock/hubs/h2', ROLES);
    expect(page.type).toBe(HubView);
    expect(page.props.hub).toBe(closed);
    await expect(hubMetadata(props('h2'))).resolves.toEqual({ title: 'Old Town Hub' });
  });

  it('is the portal’s 404 for an unknown id', async () => {
    await expect(HubPage(props('nope'))).rejects.toBe(NOT_FOUND);
    await expect(hubMetadata(props('nope'))).resolves.toEqual({});
  });

  it('shows an error alert, not a 404, when the hubs cannot be loaded', async () => {
    vi.mocked(api.listHubs).mockResolvedValue({ ok: false, status: 503 });

    const page = (await HubPage(props('h1'))) as AnyElement;

    expect(page.props.role).toBe('alert');
    expect(page.props.children).toBe('This hub could not be loaded just now.');
    await expect(hubMetadata(props('h1'))).resolves.toEqual({});
  });

  it.each([
    ['list', () => HubsPage()],
    ['new', () => NewHubPage()],
    ['edit', () => HubPage(props('h1'))],
  ])('keeps a refused role out of the %s page', async (_name, open) => {
    vi.mocked(requireStaff).mockRejectedValue(NOT_FOUND);

    await expect(open()).rejects.toBe(NOT_FOUND);
    expect(api.listHubs).not.toHaveBeenCalled();
  });
});
