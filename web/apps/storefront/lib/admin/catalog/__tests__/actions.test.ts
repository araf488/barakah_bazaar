import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));
vi.mock('../../session', () => ({ staffCaller: vi.fn() }));
vi.mock('../api', () => ({
  staffCatalogApi: {
    createProduct: vi.fn(),
    updateProduct: vi.fn(),
    publish: vi.fn(),
    unpublish: vi.fn(),
    createVariant: vi.fn(),
    updateVariant: vi.fn(),
    createCategory: vi.fn(),
    updateCategory: vi.fn(),
    deactivateCategory: vi.fn(),
    importProducts: vi.fn(),
    uploadUrl: vi.fn(),
    addImage: vi.fn(),
    updateImage: vi.fn(),
    makePrimary: vi.fn(),
    deleteImage: vi.fn(),
    categoryUploadUrl: vi.fn(),
    setCategoryImage: vi.fn(),
    removeCategoryImage: vi.fn(),
  },
}));

const actions = await import('../actions');
const { staffCaller } = await import('../../session');
const { staffCatalogApi: api } = await import('../api');
const { refresh } = await import('next/cache');

const CALLER = { deviceId: 'd', accessToken: 'at' };
const IDLE = { status: 'idle' } as const;
const OK = { ok: true, data: { id: 'new-1' } as never } as const;
const SIGNED_OUT = 'Your session has ended. Sign in again to continue.';
const INVALID = 'Something in the form is not right. Reload the page and try again.';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

const PRODUCT = {
  slug: 'ajwa-dates',
  nameEn: 'Ajwa Dates',
  nameBn: 'আজওয়া',
  categoryId: 'cat-1',
  pricingMode: 'UNIT',
  storageType: 'AMBIENT',
};
const PRODUCT_INPUT = {
  slug: 'ajwa-dates',
  nameEn: 'Ajwa Dates',
  nameBn: 'আজওয়া',
  descriptionEn: null,
  descriptionBn: null,
  categoryId: 'cat-1',
  brand: null,
  pricingMode: 'UNIT',
  isPerishable: false,
  shelfLifeHours: null,
  storageType: 'AMBIENT',
  maxDeliveryDistanceKm: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(staffCaller).mockResolvedValue(CALLER);
});

describe('createProductAction', () => {
  it('creates the draft and opens it', async () => {
    vi.mocked(api.createProduct).mockResolvedValue(OK);

    await expect(actions.createProductAction(IDLE, form(PRODUCT))).rejects.toThrow(
      'REDIRECT:/admin/catalog/new-1',
    );
    expect(api.createProduct).toHaveBeenCalledWith(CALLER, PRODUCT_INPUT);
  });

  it('names the first form problem without calling the API', async () => {
    await expect(
      actions.createProductAction(IDLE, form({ ...PRODUCT, nameEn: '' })),
    ).resolves.toMatchObject({ status: 'error', message: 'Enter the English name.' });
    expect(api.createProduct).not.toHaveBeenCalled();
  });

  it('shows the API’s reason for a 409', async () => {
    vi.mocked(api.createProduct).mockResolvedValue({
      ok: false,
      status: 409,
      message: 'That slug is already used.',
    });

    await expect(actions.createProductAction(IDLE, form(PRODUCT))).resolves.toMatchObject({
      status: 'error',
      message: 'That slug is already used.',
    });
  });

  it('gives a fixed sentence for a 403', async () => {
    vi.mocked(api.createProduct).mockResolvedValue({ ok: false, status: 403, message: 'secret' });

    await expect(actions.createProductAction(IDLE, form(PRODUCT))).resolves.toMatchObject({
      message: 'Your role cannot do this.',
    });
  });

  it('says the session ended without a staff session', async () => {
    vi.mocked(staffCaller).mockResolvedValue(null);

    await expect(actions.createProductAction(IDLE, form(PRODUCT))).resolves.toMatchObject({
      message: SIGNED_OUT,
    });
    expect(api.createProduct).not.toHaveBeenCalled();
  });
});

describe('updateProductAction', () => {
  it('saves the details and refreshes', async () => {
    vi.mocked(api.updateProduct).mockResolvedValue(OK);

    await expect(
      actions.updateProductAction(IDLE, form({ ...PRODUCT, productId: 'p1' })),
    ).resolves.toMatchObject({ status: 'done' });
    expect(api.updateProduct).toHaveBeenCalledWith(CALLER, 'p1', PRODUCT_INPUT);
    expect(refresh).toHaveBeenCalled();
  });

  it('refuses a missing product id, but names a form problem first', async () => {
    await expect(actions.updateProductAction(IDLE, form(PRODUCT))).resolves.toMatchObject({
      message: INVALID,
    });
    await expect(
      actions.updateProductAction(IDLE, form({ ...PRODUCT, categoryId: '' })),
    ).resolves.toMatchObject({ message: 'Choose a category.' });
    expect(api.updateProduct).not.toHaveBeenCalled();
  });

  it('shows the API’s reason for a 409 and does not refresh', async () => {
    vi.mocked(api.updateProduct).mockResolvedValue({
      ok: false,
      status: 409,
      message: 'That slug is already used.',
    });

    await expect(
      actions.updateProductAction(IDLE, form({ ...PRODUCT, productId: 'p1' })),
    ).resolves.toMatchObject({ message: 'That slug is already used.' });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('says the session ended on a 401', async () => {
    vi.mocked(api.updateProduct).mockResolvedValue({ ok: false, status: 401, message: null });

    await expect(
      actions.updateProductAction(IDLE, form({ ...PRODUCT, productId: 'p1' })),
    ).resolves.toMatchObject({ message: SIGNED_OUT });
  });
});

describe('setPublishedAction', () => {
  it('publishes when the button says so', async () => {
    vi.mocked(api.publish).mockResolvedValue(OK);

    await expect(
      actions.setPublishedAction(IDLE, form({ productId: 'p1', publish: 'true' })),
    ).resolves.toMatchObject({ status: 'done' });
    expect(api.publish).toHaveBeenCalledWith(CALLER, 'p1');
    expect(api.unpublish).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
  });

  it('unpublishes otherwise', async () => {
    vi.mocked(api.unpublish).mockResolvedValue(OK);

    await actions.setPublishedAction(IDLE, form({ productId: 'p1', publish: 'false' }));

    expect(api.unpublish).toHaveBeenCalledWith(CALLER, 'p1');
    expect(api.publish).not.toHaveBeenCalled();
  });

  it('refuses a missing product id', async () => {
    await expect(
      actions.setPublishedAction(IDLE, form({ publish: 'true' })),
    ).resolves.toMatchObject({ message: INVALID });
  });

  it('shows the API’s reason when publishing is refused', async () => {
    vi.mocked(api.publish).mockResolvedValue({
      ok: false,
      status: 409,
      message: 'Add an active variant first.',
    });

    await expect(
      actions.setPublishedAction(IDLE, form({ productId: 'p1', publish: 'true' })),
    ).resolves.toMatchObject({ message: 'Add an active variant first.' });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('says the session ended without a staff session', async () => {
    vi.mocked(staffCaller).mockResolvedValue(null);

    await expect(
      actions.setPublishedAction(IDLE, form({ productId: 'p1', publish: 'true' })),
    ).resolves.toMatchObject({ message: SIGNED_OUT });
  });
});

const VARIANT = {
  productId: 'p1',
  productPricingMode: 'UNIT',
  sku: 'A-1',
  nameEn: 'Pack',
  nameBn: 'প্যাক',
  price: '125.50',
  unitLabel: '500g',
};
const VARIANT_INPUT = {
  sku: 'A-1',
  nameEn: 'Pack',
  nameBn: 'প্যাক',
  pricePoysha: 12550,
  compareAtPricePoysha: null,
  weightGrams: null,
  unitLabel: '500g',
};

describe('saveVariantAction', () => {
  it('adds a variant, sending poysha', async () => {
    vi.mocked(api.createVariant).mockResolvedValue(OK);

    await expect(actions.saveVariantAction(IDLE, form(VARIANT))).resolves.toMatchObject({
      status: 'done',
    });
    expect(api.createVariant).toHaveBeenCalledWith(CALLER, 'p1', VARIANT_INPUT);
    expect(api.updateVariant).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
  });

  it('saves an existing variant when it has an id', async () => {
    vi.mocked(api.updateVariant).mockResolvedValue(OK);

    await actions.saveVariantAction(IDLE, form({ ...VARIANT, variantId: 'v1' }));

    expect(api.updateVariant).toHaveBeenCalledWith(CALLER, 'v1', VARIANT_INPUT);
    expect(api.createVariant).not.toHaveBeenCalled();
  });

  it.each([{ productId: '' }, { productPricingMode: 'PER_KG' }, { productPricingMode: '' }])(
    'refuses %j',
    async (over) => {
      await expect(
        actions.saveVariantAction(IDLE, form({ ...VARIANT, ...over })),
      ).resolves.toMatchObject({ message: INVALID });
      expect(api.createVariant).not.toHaveBeenCalled();
    },
  );

  it('needs the weight for a product priced by weight', async () => {
    await expect(
      actions.saveVariantAction(IDLE, form({ ...VARIANT, productPricingMode: 'WEIGHT' })),
    ).resolves.toMatchObject({
      message: 'A product sold by weight needs each variant’s weight in grams.',
    });
    expect(api.createVariant).not.toHaveBeenCalled();
  });

  it('names a bad price without calling the API', async () => {
    await expect(
      actions.saveVariantAction(IDLE, form({ ...VARIANT, price: '0' })),
    ).resolves.toMatchObject({
      message: 'Enter the price in taka, such as 1250 or 1250.50, up to ৳1,000,000.',
    });
  });

  it('shows the API’s reason for a taken SKU', async () => {
    vi.mocked(api.createVariant).mockResolvedValue({
      ok: false,
      status: 409,
      message: 'That SKU is already used.',
    });

    await expect(actions.saveVariantAction(IDLE, form(VARIANT))).resolves.toMatchObject({
      message: 'That SKU is already used.',
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('says the session ended without a staff session', async () => {
    vi.mocked(staffCaller).mockResolvedValue(null);

    await expect(actions.saveVariantAction(IDLE, form(VARIANT))).resolves.toMatchObject({
      message: SIGNED_OUT,
    });
  });
});

const CATEGORY = { slug: 'dates', nameEn: 'Dates', nameBn: 'খেজুর' };
const CATEGORY_INPUT = {
  slug: 'dates',
  nameEn: 'Dates',
  nameBn: 'খেজুর',
  parentId: null,
  sortOrder: 0,
};

describe('saveCategoryAction', () => {
  it('adds a category', async () => {
    vi.mocked(api.createCategory).mockResolvedValue(OK);

    await expect(actions.saveCategoryAction(IDLE, form(CATEGORY))).resolves.toMatchObject({
      status: 'done',
    });
    expect(api.createCategory).toHaveBeenCalledWith(CALLER, CATEGORY_INPUT);
    expect(refresh).toHaveBeenCalled();
  });

  it('saves an existing category when it has an id', async () => {
    vi.mocked(api.updateCategory).mockResolvedValue(OK);

    await actions.saveCategoryAction(IDLE, form({ ...CATEGORY, categoryId: 'c1', parentId: 'c0' }));

    expect(api.updateCategory).toHaveBeenCalledWith(CALLER, 'c1', {
      ...CATEGORY_INPUT,
      parentId: 'c0',
    });
  });

  it('refuses a category inside itself', async () => {
    await expect(
      actions.saveCategoryAction(IDLE, form({ ...CATEGORY, categoryId: 'c1', parentId: 'c1' })),
    ).resolves.toMatchObject({ message: INVALID });
    expect(api.updateCategory).not.toHaveBeenCalled();
  });

  it('names a form problem without calling the API', async () => {
    await expect(
      actions.saveCategoryAction(IDLE, form({ ...CATEGORY, nameEn: '' })),
    ).resolves.toMatchObject({ message: 'Enter the English name.' });
    expect(api.createCategory).not.toHaveBeenCalled();
  });

  it('shows the API’s reason for a 409', async () => {
    vi.mocked(api.createCategory).mockResolvedValue({
      ok: false,
      status: 409,
      message: 'That slug is already used.',
    });

    await expect(actions.saveCategoryAction(IDLE, form(CATEGORY))).resolves.toMatchObject({
      message: 'That slug is already used.',
    });
  });

  it('gives a fixed sentence for a 403', async () => {
    vi.mocked(api.createCategory).mockResolvedValue({ ok: false, status: 403, message: null });

    await expect(actions.saveCategoryAction(IDLE, form(CATEGORY))).resolves.toMatchObject({
      message: 'Your role cannot do this.',
    });
  });

  it('says the session ended without a staff session', async () => {
    vi.mocked(staffCaller).mockResolvedValue(null);

    await expect(actions.saveCategoryAction(IDLE, form(CATEGORY))).resolves.toMatchObject({
      message: SIGNED_OUT,
    });
  });
});

describe('deactivateCategoryAction', () => {
  it('switches the category off and refreshes', async () => {
    vi.mocked(api.deactivateCategory).mockResolvedValue(OK);

    await expect(
      actions.deactivateCategoryAction(IDLE, form({ categoryId: 'c1' })),
    ).resolves.toMatchObject({ status: 'done' });
    expect(api.deactivateCategory).toHaveBeenCalledWith(CALLER, 'c1');
    expect(refresh).toHaveBeenCalled();
  });

  it('refuses a missing id', async () => {
    await expect(actions.deactivateCategoryAction(IDLE, form({}))).resolves.toMatchObject({
      message: INVALID,
    });
  });

  it('shows the API’s reason when live products block it', async () => {
    vi.mocked(api.deactivateCategory).mockResolvedValue({
      ok: false,
      status: 409,
      message: 'This category has live products.',
    });

    await expect(
      actions.deactivateCategoryAction(IDLE, form({ categoryId: 'c1' })),
    ).resolves.toMatchObject({ message: 'This category has live products.' });
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('imageAction', () => {
  it('saves the description, an empty one as null', async () => {
    vi.mocked(api.updateImage).mockResolvedValue({ ok: true, data: {} as never });

    await actions.imageAction(IDLE, form({ imageId: 'i1', altText: ' Front ' }));
    await actions.imageAction(IDLE, form({ imageId: 'i1', altText: '' }));

    expect(api.updateImage).toHaveBeenNthCalledWith(1, CALLER, 'i1', 'Front');
    expect(api.updateImage).toHaveBeenNthCalledWith(2, CALLER, 'i1', null);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('makes a picture the main one', async () => {
    vi.mocked(api.makePrimary).mockResolvedValue({ ok: true, data: {} as never });

    await expect(
      actions.imageAction(IDLE, form({ imageId: 'i1', intent: 'primary' })),
    ).resolves.toMatchObject({ status: 'done' });
    expect(api.makePrimary).toHaveBeenCalledWith(CALLER, 'i1');
    expect(api.updateImage).not.toHaveBeenCalled();
  });

  it('removes a picture', async () => {
    vi.mocked(api.deleteImage).mockResolvedValue({ ok: true, data: undefined });

    await actions.imageAction(IDLE, form({ imageId: 'i1', intent: 'delete' }));

    expect(api.deleteImage).toHaveBeenCalledWith(CALLER, 'i1');
    expect(refresh).toHaveBeenCalled();
  });

  it('refuses a missing id and a description over 200 characters', async () => {
    await expect(actions.imageAction(IDLE, form({ intent: 'delete' }))).resolves.toMatchObject({
      message: INVALID,
    });
    await expect(
      actions.imageAction(IDLE, form({ imageId: 'i1', altText: 'x'.repeat(201) })),
    ).resolves.toMatchObject({ message: INVALID });
    expect(api.deleteImage).not.toHaveBeenCalled();
    expect(api.updateImage).not.toHaveBeenCalled();
  });

  it('shows the API’s reason for a 409', async () => {
    vi.mocked(api.deleteImage).mockResolvedValue({
      ok: false,
      status: 409,
      message: 'A live product needs a picture.',
    });

    await expect(
      actions.imageAction(IDLE, form({ imageId: 'i1', intent: 'delete' })),
    ).resolves.toMatchObject({ message: 'A live product needs a picture.' });
  });

  it('says the session ended without a staff session', async () => {
    vi.mocked(staffCaller).mockResolvedValue(null);

    await expect(
      actions.imageAction(IDLE, form({ imageId: 'i1', intent: 'primary' })),
    ).resolves.toMatchObject({ message: SIGNED_OUT });
  });
});

describe('a category’s picture', () => {
  it('returns where to put the file', async () => {
    vi.mocked(api.categoryUploadUrl).mockResolvedValue({
      ok: true,
      data: {
        signedUrl: 'https://s.test/put',
        expiresInSeconds: 60,
        objectPath: 'categories/c1/a',
      },
    });

    await expect(
      actions.requestCategoryUploadAction('c1', 'picture', 'image/webp'),
    ).resolves.toEqual({
      status: 'ready',
      signedUrl: 'https://s.test/put',
      objectPath: 'categories/c1/a',
    });
    expect(api.categoryUploadUrl).toHaveBeenCalledWith(CALLER, 'c1', 'picture', 'image/webp');
    expect(api.uploadUrl).not.toHaveBeenCalled();
  });

  it('refuses a file of another kind and a missing id before any call', async () => {
    const refused = { status: 'error', message: 'Choose a JPEG, PNG or WebP picture.' };

    await expect(actions.requestCategoryUploadAction('c1', 'a', 'image/gif')).resolves.toEqual(
      refused,
    );
    await expect(actions.requestCategoryUploadAction('', 'a', 'image/png')).resolves.toEqual(
      refused,
    );
    expect(api.categoryUploadUrl).not.toHaveBeenCalled();
  });

  it('records the uploaded picture and refreshes', async () => {
    vi.mocked(api.setCategoryImage).mockResolvedValue(OK);

    await expect(
      actions.setCategoryImageAction('c1', 'categories/c1/a.webp'),
    ).resolves.toMatchObject({ status: 'done' });
    expect(api.setCategoryImage).toHaveBeenCalledWith(CALLER, 'c1', 'categories/c1/a.webp');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('removes the picture and refreshes', async () => {
    vi.mocked(api.removeCategoryImage).mockResolvedValue(OK);

    await expect(actions.removeCategoryImageAction('c1')).resolves.toMatchObject({
      status: 'done',
    });
    expect(api.removeCategoryImage).toHaveBeenCalledWith(CALLER, 'c1');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('refuses missing ids and paths before any call', async () => {
    for (const refused of [
      actions.setCategoryImageAction('', 'categories/c1/a.webp'),
      actions.setCategoryImageAction('c1', ''),
      actions.removeCategoryImageAction(''),
    ]) {
      await expect(refused).resolves.toMatchObject({ message: INVALID });
    }
    expect(staffCaller).not.toHaveBeenCalled();
  });

  it('shows why a file could not be deleted, and does not refresh', async () => {
    vi.mocked(api.removeCategoryImage).mockResolvedValue({
      ok: false,
      status: 502,
      message: 'The picture file could not be deleted.',
    });

    await expect(actions.removeCategoryImageAction('c1')).resolves.toMatchObject({
      status: 'error',
      message: 'The picture file could not be deleted.',
    });
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('requestUploadAction', () => {
  it('returns where to put the file', async () => {
    vi.mocked(api.uploadUrl).mockResolvedValue({
      ok: true,
      data: {
        signedUrl: 'https://storage.test/put?x=1',
        expiresInSeconds: 60,
        objectPath: 'products/p1/a.png',
      },
    });

    await expect(actions.requestUploadAction('p1', 'a.png', 'image/png')).resolves.toEqual({
      status: 'ready',
      signedUrl: 'https://storage.test/put?x=1',
      objectPath: 'products/p1/a.png',
    });
    expect(api.uploadUrl).toHaveBeenCalledWith(CALLER, 'p1', 'a.png', 'image/png');
  });

  it.each([
    ['p1', 'a.gif', 'image/gif'],
    ['p1', 'a.pdf', 'application/pdf'],
    ['p1', '', 'image/png'],
    ['', 'a.png', 'image/png'],
  ])('refuses %j %j %j before any call', async (productId, fileName, type) => {
    await expect(actions.requestUploadAction(productId, fileName, type)).resolves.toEqual({
      status: 'error',
      message: 'Choose a JPEG, PNG or WebP picture.',
    });
    expect(staffCaller).not.toHaveBeenCalled();
    expect(api.uploadUrl).not.toHaveBeenCalled();
  });

  it.each(['image/jpeg', 'image/webp'])('allows %s', async (type) => {
    vi.mocked(api.uploadUrl).mockResolvedValue({
      ok: true,
      data: { signedUrl: 's', expiresInSeconds: 1, objectPath: 'o' },
    });

    await expect(actions.requestUploadAction('p1', 'a', type)).resolves.toMatchObject({
      status: 'ready',
    });
  });

  it('says the session ended without a staff session', async () => {
    vi.mocked(staffCaller).mockResolvedValue(null);

    await expect(actions.requestUploadAction('p1', 'a.png', 'image/png')).resolves.toEqual({
      status: 'error',
      message: SIGNED_OUT,
    });
  });

  it('shows the API’s reason for a 409 and a fixed sentence for a 403', async () => {
    vi.mocked(api.uploadUrl).mockResolvedValueOnce({
      ok: false,
      status: 409,
      message: 'A product holds at most 10 pictures.',
    });
    vi.mocked(api.uploadUrl).mockResolvedValueOnce({ ok: false, status: 403, message: 'x' });

    await expect(actions.requestUploadAction('p1', 'a.png', 'image/png')).resolves.toEqual({
      status: 'error',
      message: 'A product holds at most 10 pictures.',
    });
    await expect(actions.requestUploadAction('p1', 'a.png', 'image/png')).resolves.toEqual({
      status: 'error',
      message: 'Your role cannot do this.',
    });
  });
});

describe('registerImageAction', () => {
  it('records the picture with a trimmed description and refreshes', async () => {
    vi.mocked(api.addImage).mockResolvedValue({ ok: true, data: {} as never });

    await expect(
      actions.registerImageAction('p1', 'products/p1/a.png', ' A pack ', true),
    ).resolves.toMatchObject({ status: 'done' });
    expect(api.addImage).toHaveBeenCalledWith(CALLER, 'p1', 'products/p1/a.png', 'A pack', true);
    expect(refresh).toHaveBeenCalled();
  });

  it('sends an empty description as null', async () => {
    vi.mocked(api.addImage).mockResolvedValue({ ok: true, data: {} as never });

    await actions.registerImageAction('p1', 'o', '  ', false);

    expect(api.addImage).toHaveBeenCalledWith(CALLER, 'p1', 'o', null, false);
  });

  it('refuses a missing id or path and a description over 200 characters', async () => {
    const refused = [
      actions.registerImageAction('', 'o', '', false),
      actions.registerImageAction('p1', '', '', false),
      actions.registerImageAction('p1', 'o', 'x'.repeat(201), false),
    ];
    for (const result of await Promise.all(refused)) {
      expect(result).toMatchObject({ message: INVALID });
    }
    expect(api.addImage).not.toHaveBeenCalled();
  });

  it('shows the API’s reason for a 409', async () => {
    vi.mocked(api.addImage).mockResolvedValue({
      ok: false,
      status: 409,
      message: 'A product holds at most 10 pictures.',
    });

    await expect(actions.registerImageAction('p1', 'o', '', false)).resolves.toMatchObject({
      message: 'A product holds at most 10 pictures.',
    });
    expect(refresh).not.toHaveBeenCalled();
  });
});

const REPORT = {
  dryRun: true,
  applied: false,
  totalRows: 2,
  productsCreated: 1,
  variantsCreated: 2,
  issues: [],
};

describe('importAction', () => {
  it('checks the file by default, answering the report with the text kept', async () => {
    vi.mocked(api.importProducts).mockResolvedValue({ ok: true, data: REPORT });

    await expect(
      actions.importAction({ status: 'idle' }, form({ csv: 'a,b\n1,2' })),
    ).resolves.toMatchObject({ status: 'report', ...REPORT, csv: 'a,b\n1,2' });
    expect(api.importProducts).toHaveBeenCalledWith(CALLER, 'a,b\n1,2', true);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('imports when the mode is apply, and refreshes once applied', async () => {
    vi.mocked(api.importProducts).mockResolvedValue({
      ok: true,
      data: { ...REPORT, dryRun: false, applied: true },
    });

    await expect(
      actions.importAction({ status: 'idle' }, form({ csv: 'a,b', mode: 'apply' })),
    ).resolves.toMatchObject({ status: 'report', applied: true });
    expect(api.importProducts).toHaveBeenCalledWith(CALLER, 'a,b', false);
    expect(refresh).toHaveBeenCalled();
  });

  it('checks when the mode is check', async () => {
    vi.mocked(api.importProducts).mockResolvedValue({ ok: true, data: REPORT });

    await actions.importAction({ status: 'idle' }, form({ csv: 'a', mode: 'check' }));

    expect(api.importProducts).toHaveBeenCalledWith(CALLER, 'a', true);
  });

  it('hands back the issues the API found', async () => {
    const issues = [{ line: 3, column: 'sku', message: 'SKU is required.' }];
    vi.mocked(api.importProducts).mockResolvedValue({ ok: true, data: { ...REPORT, issues } });

    await expect(
      actions.importAction({ status: 'idle' }, form({ csv: 'a' })),
    ).resolves.toMatchObject({ issues });
  });

  it.each(['', '   \n '])('asks for a file when the text is %j', async (csv) => {
    await expect(actions.importAction({ status: 'idle' }, form({ csv }))).resolves.toMatchObject({
      status: 'error',
      message: 'Choose a CSV file or paste its text.',
    });
    expect(api.importProducts).not.toHaveBeenCalled();
  });

  it('refuses text over 1 MB, counted in bytes', async () => {
    const tooBig = 'ক'.repeat(333_334);
    expect(tooBig.length).toBeLessThan(1_000_000);

    await expect(
      actions.importAction({ status: 'idle' }, form({ csv: tooBig })),
    ).resolves.toMatchObject({
      status: 'error',
      message: 'The file is over 1 MB. Split it into smaller files.',
    });
    expect(api.importProducts).not.toHaveBeenCalled();
  });

  it('accepts text of exactly 1,000,000 bytes', async () => {
    vi.mocked(api.importProducts).mockResolvedValue({ ok: true, data: REPORT });

    await expect(
      actions.importAction({ status: 'idle' }, form({ csv: 'a'.repeat(1_000_000) })),
    ).resolves.toMatchObject({ status: 'report' });
  });

  it('shows the API’s reason for a 400 and a fixed sentence for a 403', async () => {
    vi.mocked(api.importProducts).mockResolvedValueOnce({
      ok: false,
      status: 400,
      message: 'The CSV is missing the sku column.',
    });
    vi.mocked(api.importProducts).mockResolvedValueOnce({ ok: false, status: 403, message: 'x' });

    await expect(
      actions.importAction({ status: 'idle' }, form({ csv: 'a' })),
    ).resolves.toMatchObject({ status: 'error', message: 'The CSV is missing the sku column.' });
    await expect(
      actions.importAction({ status: 'idle' }, form({ csv: 'a' })),
    ).resolves.toMatchObject({ status: 'error', message: 'Your role cannot do this.' });
  });

  it('says the session ended without a staff session', async () => {
    vi.mocked(staffCaller).mockResolvedValue(null);

    await expect(
      actions.importAction({ status: 'idle' }, form({ csv: 'a' })),
    ).resolves.toMatchObject({ status: 'error', message: SIGNED_OUT });
  });
});
