import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse } from '../../../../test/fixtures';

vi.mock('../../session', () => ({ staffCaller: vi.fn() }));

const { getStaffProduct, listStaffCategories, listStaffProducts, staffCatalogApi } =
  await import('../api');
const { staffCaller } = await import('../../session');

const CALLER = { deviceId: 'd', accessToken: 'staff-at' };
const BASE = 'http://api.internal/api/v1';

beforeEach(() => {
  vi.stubEnv('WEB_INTERNAL_API_BASE_URL', BASE);
  vi.mocked(staffCaller).mockResolvedValue(CALLER);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const calls = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls.map(([url, init]) => [
    url,
    (init as RequestInit).method,
    (init as RequestInit).body,
  ]);

describe('reads', () => {
  it('lists products 20 to a page with only the filters given', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);

    await listStaffProducts({ page: 1 });
    await listStaffProducts({ page: 2, status: 'DRAFT', categoryId: 'c1', search: 'ajwa dates' });

    expect(calls(fetchMock)).toEqual([
      [`${BASE}/admin/catalog/products?page=1&limit=20`, 'GET', undefined],
      [
        `${BASE}/admin/catalog/products?page=2&limit=20&status=DRAFT&categoryId=c1&search=ajwa+dates`,
        'GET',
        undefined,
      ],
    ]);
  });

  it('reads one product and the categories', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);

    await getStaffProduct('p/1');
    await listStaffCategories();

    expect(calls(fetchMock)).toEqual([
      [`${BASE}/admin/catalog/products/p%2F1`, 'GET', undefined],
      [`${BASE}/admin/catalog/categories`, 'GET', undefined],
    ]);
  });

  it('answers 401 without a staff session, calling nothing', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.mocked(staffCaller).mockResolvedValue(null);

    await expect(listStaffProducts({ page: 3 })).resolves.toEqual({ ok: false, status: 401 });
    await expect(getStaffProduct('p9')).resolves.toEqual({ ok: false, status: 401 });
    await expect(listStaffCategories()).resolves.toEqual({ ok: false, status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

const PRODUCT = {
  slug: 'ajwa',
  nameEn: 'Ajwa',
  nameBn: 'আজওয়া',
  descriptionEn: null,
  descriptionBn: null,
  categoryId: 'c1',
  brand: null,
  pricingMode: 'UNIT',
  isPerishable: false,
  shelfLifeHours: null,
  storageType: 'AMBIENT',
  maxDeliveryDistanceKm: null,
} as const;
const VARIANT = {
  sku: 'A-1',
  nameEn: 'Pack',
  nameBn: 'প্যাক',
  pricePoysha: 12500,
  compareAtPricePoysha: null,
  weightGrams: null,
  unitLabel: '500g',
};
const CATEGORY = {
  slug: 'dates',
  nameEn: 'Dates',
  nameBn: 'খেজুর',
  parentId: null,
  sortOrder: 0,
};

describe('writes', () => {
  it('uses the right method, path and body for each', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);
    const api = staffCatalogApi;

    await api.createProduct(CALLER, PRODUCT);
    await api.updateProduct(CALLER, 'p/1', PRODUCT);
    await api.publish(CALLER, 'p1');
    await api.unpublish(CALLER, 'p1');
    await api.createVariant(CALLER, 'p1', VARIANT);
    await api.updateVariant(CALLER, 'v1', VARIANT);
    await api.createCategory(CALLER, CATEGORY);
    await api.updateCategory(CALLER, 'c1', CATEGORY);
    await api.deactivateCategory(CALLER, 'c1');
    await api.importProducts(CALLER, 'slug,nameEn\n', true);
    await api.importProducts(CALLER, 'a,b', false);

    expect(calls(fetchMock)).toEqual([
      [`${BASE}/admin/catalog/products`, 'POST', JSON.stringify(PRODUCT)],
      [`${BASE}/admin/catalog/products/p%2F1`, 'PATCH', JSON.stringify(PRODUCT)],
      [`${BASE}/admin/catalog/products/p1/publish`, 'PATCH', undefined],
      [`${BASE}/admin/catalog/products/p1/unpublish`, 'PATCH', undefined],
      [`${BASE}/admin/catalog/products/p1/variants`, 'POST', JSON.stringify(VARIANT)],
      [`${BASE}/admin/catalog/variants/v1`, 'PATCH', JSON.stringify(VARIANT)],
      [`${BASE}/admin/catalog/categories`, 'POST', JSON.stringify(CATEGORY)],
      [`${BASE}/admin/catalog/categories/c1`, 'PATCH', JSON.stringify(CATEGORY)],
      [`${BASE}/admin/catalog/categories/c1/deactivate`, 'PATCH', undefined],
      [
        `${BASE}/admin/catalog/import`,
        'POST',
        JSON.stringify({ csv: 'slug,nameEn\n', dryRun: true }),
      ],
      [`${BASE}/admin/catalog/import`, 'POST', JSON.stringify({ csv: 'a,b', dryRun: false })],
    ]);
  });

  it('asks for an upload URL and records a picture, sending the alt text only when given', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);
    const api = staffCatalogApi;

    await api.uploadUrl(CALLER, 'p1', 'dates.png', 'image/png');
    await api.addImage(CALLER, 'p1', 'products/p1/a.png', null, true);
    await api.addImage(CALLER, 'p1', 'products/p1/b.png', 'A pack', false);

    expect(calls(fetchMock)).toEqual([
      [
        `${BASE}/admin/catalog/products/p1/images/upload-url`,
        'POST',
        JSON.stringify({ fileName: 'dates.png', contentType: 'image/png' }),
      ],
      [
        `${BASE}/admin/catalog/products/p1/images`,
        'POST',
        JSON.stringify({ objectPath: 'products/p1/a.png', isPrimary: true }),
      ],
      [
        `${BASE}/admin/catalog/products/p1/images`,
        'POST',
        JSON.stringify({ objectPath: 'products/p1/b.png', altText: 'A pack', isPrimary: false }),
      ],
    ]);
  });

  it('uploads, sets and removes a category’s picture', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);

    await staffCatalogApi.categoryUploadUrl(CALLER, 'c/1', 'picture', 'image/webp');
    await staffCatalogApi.setCategoryImage(CALLER, 'c1', 'categories/c1/a.webp');
    await staffCatalogApi.removeCategoryImage(CALLER, 'c1');

    expect(calls(fetchMock)).toEqual([
      [
        `${BASE}/admin/catalog/categories/c%2F1/image/upload-url`,
        'POST',
        JSON.stringify({ fileName: 'picture', contentType: 'image/webp' }),
      ],
      [
        `${BASE}/admin/catalog/categories/c1/image`,
        'PUT',
        JSON.stringify({ objectPath: 'categories/c1/a.webp' }),
      ],
      [`${BASE}/admin/catalog/categories/c1/image`, 'DELETE', undefined],
    ]);
  });

  it('updates, promotes and deletes a picture', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(async () => jsonResponse({}))
      .mockImplementationOnce(async () => jsonResponse({}))
      .mockImplementationOnce(async () => jsonResponse({}))
      .mockImplementationOnce(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    const api = staffCatalogApi;

    await api.updateImage(CALLER, 'i/1', 'Front');
    await api.updateImage(CALLER, 'i1', null);
    await api.makePrimary(CALLER, 'i1');
    const removed = await api.deleteImage(CALLER, 'i1');

    expect(calls(fetchMock)).toEqual([
      [`${BASE}/admin/catalog/images/i%2F1`, 'PATCH', JSON.stringify({ altText: 'Front' })],
      [`${BASE}/admin/catalog/images/i1`, 'PATCH', JSON.stringify({ altText: null })],
      [`${BASE}/admin/catalog/images/i1/primary`, 'PATCH', undefined],
      [`${BASE}/admin/catalog/images/i1`, 'DELETE', undefined],
    ]);
    expect(removed).toEqual({ ok: true, data: undefined });
  });

  it('keeps the refusal’s message, so a taken slug is named', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ message: 'That slug is already used.' }, 409)),
    );

    await expect(staffCatalogApi.createProduct(CALLER, PRODUCT)).resolves.toEqual({
      ok: false,
      status: 409,
      message: 'That slug is already used.',
    });
  });
});
