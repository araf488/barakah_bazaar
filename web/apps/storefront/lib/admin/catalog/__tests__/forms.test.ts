import { describe, expect, it } from 'vitest';

import { type Parsed, parseCategoryForm, parseProductForm, parseVariantForm } from '../forms';

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

const PRODUCT = {
  slug: 'ajwa-dates',
  nameEn: 'Ajwa Dates',
  nameBn: 'আজওয়া খেজুর',
  categoryId: 'cat-1',
  pricingMode: 'UNIT',
  storageType: 'AMBIENT',
};
const product = (over: Record<string, string> = {}) =>
  parseProductForm(form({ ...PRODUCT, ...over }));
const message = (parsed: Parsed<unknown>) => (parsed.ok ? '' : parsed.message);

describe('parseProductForm', () => {
  it('reads a minimal product, with empty optional fields as null', () => {
    expect(product()).toEqual({
      ok: true,
      input: {
        slug: 'ajwa-dates',
        nameEn: 'Ajwa Dates',
        nameBn: 'আজওয়া খেজুর',
        descriptionEn: null,
        descriptionBn: null,
        categoryId: 'cat-1',
        brand: null,
        pricingMode: 'UNIT',
        isPerishable: false,
        shelfLifeHours: null,
        storageType: 'AMBIENT',
        maxDeliveryDistanceKm: null,
      },
    });
  });

  it('reads every field, trimmed, with perishable from the checkbox', () => {
    const parsed = product({
      descriptionEn: ' Sweet ',
      descriptionBn: ' মিষ্টি ',
      brand: ' Kalmi ',
      pricingMode: 'WEIGHT',
      isPerishable: 'on',
      shelfLifeHours: '72',
      storageType: 'CHILLED',
      maxDeliveryDistanceKm: '15',
    });
    expect(parsed).toMatchObject({
      ok: true,
      input: {
        descriptionEn: 'Sweet',
        descriptionBn: 'মিষ্টি',
        brand: 'Kalmi',
        pricingMode: 'WEIGHT',
        isPerishable: true,
        shelfLifeHours: 72,
        storageType: 'CHILLED',
        maxDeliveryDistanceKm: 15,
      },
    });
  });

  it.each([
    { pricingMode: 'PER_KG' },
    { pricingMode: '' },
    { storageType: 'WARM' },
    { storageType: '' },
  ])('refuses an unknown choice %j before anything else', (over) => {
    expect(message(product({ slug: 'BAD SLUG', ...over }))).toBe(
      'Something in the form is not right. Reload the page and try again.',
    );
  });

  it.each(['', 'Ajwa Dates', 'ajwa--dates', '-ajwa', 'ajwa-', 'AJWA'])(
    'refuses the slug %j',
    (slug) => {
      expect(message(product({ slug }))).toBe(
        'The slug may hold lowercase letters, digits and single hyphens only, such as ajwa-dates-500g.',
      );
    },
  );

  it('refuses a slug over 140 characters', () => {
    expect(message(product({ slug: 'a'.repeat(141) }))).toBe(
      'The slug is too long: keep it to 140 characters.',
    );
    expect(product({ slug: 'a'.repeat(140) }).ok).toBe(true);
  });

  it('names the English name before the Bangla name', () => {
    expect(message(product({ nameEn: '', nameBn: '' }))).toBe('Enter the English name.');
    expect(message(product({ nameBn: '  ' }))).toBe('Enter the Bangla name.');
  });

  it('refuses names over 200 characters', () => {
    expect(message(product({ nameEn: 'x'.repeat(201) }))).toBe(
      'The English name is too long: keep it to 200 characters.',
    );
    expect(message(product({ nameBn: 'x'.repeat(201) }))).toBe(
      'The Bangla name is too long: keep it to 200 characters.',
    );
  });

  it('refuses descriptions over 5000 characters', () => {
    expect(message(product({ descriptionEn: 'x'.repeat(5001) }))).toBe(
      'The English description is too long: keep it to 5000 characters.',
    );
    expect(message(product({ descriptionBn: 'x'.repeat(5001) }))).toBe(
      'The Bangla description is too long: keep it to 5000 characters.',
    );
    expect(product({ descriptionEn: 'x'.repeat(5000) }).ok).toBe(true);
  });

  it('needs a category', () => {
    expect(message(product({ categoryId: '' }))).toBe('Choose a category.');
  });

  it('refuses a brand over 120 characters', () => {
    expect(message(product({ brand: 'b'.repeat(121) }))).toBe(
      'The brand is too long: keep it to 120 characters.',
    );
  });

  it.each(['0', '-1', '1.5', 'many'])('refuses the shelf life %j', (shelfLifeHours) => {
    expect(message(product({ shelfLifeHours }))).toBe(
      'The shelf life must be a whole number of 1 or more.',
    );
  });

  it('needs a shelf life for a perishable product', () => {
    expect(message(product({ isPerishable: 'on' }))).toBe(
      'A perishable product needs its shelf life in hours.',
    );
  });

  it('lets a product that is not perishable keep an optional shelf life', () => {
    expect(product({ shelfLifeHours: '24' })).toMatchObject({
      ok: true,
      input: { isPerishable: false, shelfLifeHours: 24 },
    });
  });

  it.each(['0', 'far'])('refuses the furthest delivery %j', (maxDeliveryDistanceKm) => {
    expect(message(product({ maxDeliveryDistanceKm }))).toBe(
      'The furthest delivery must be a whole number of 1 or more.',
    );
  });

  it('reports the first problem in field order', () => {
    expect(
      message(
        product({ nameEn: '', categoryId: '', shelfLifeHours: '0', maxDeliveryDistanceKm: '0' }),
      ),
    ).toBe('Enter the English name.');
    expect(message(product({ categoryId: '', shelfLifeHours: '0' }))).toBe('Choose a category.');
    expect(message(product({ shelfLifeHours: '0', maxDeliveryDistanceKm: '0' }))).toBe(
      'The shelf life must be a whole number of 1 or more.',
    );
  });
});

const VARIANT = {
  sku: 'AJW-500',
  nameEn: '500g pack',
  nameBn: '৫০০ গ্রাম',
  price: '1250.50',
  unitLabel: '500g',
};
const variant = (over: Record<string, string> = {}, mode: 'UNIT' | 'WEIGHT' = 'UNIT') =>
  parseVariantForm(form({ ...VARIANT, ...over }), mode);

describe('parseVariantForm', () => {
  it('turns taka into poysha', () => {
    expect(variant()).toEqual({
      ok: true,
      input: {
        sku: 'AJW-500',
        nameEn: '500g pack',
        nameBn: '৫০০ গ্রাম',
        pricePoysha: 125050,
        compareAtPricePoysha: null,
        weightGrams: null,
        unitLabel: '500g',
      },
    });
    expect(variant({ price: '1250' })).toMatchObject({ input: { pricePoysha: 125000 } });
    expect(variant({ price: '0.01' })).toMatchObject({ input: { pricePoysha: 1 } });
  });

  it.each(['', '0', '0.00', '-5', 'ten', '12,50', '1000000.01'])(
    'refuses the price %j',
    (price) => {
      expect(message(variant({ price }))).toBe(
        'Enter the price in taka, such as 1250 or 1250.50, up to ৳1,000,000.',
      );
    },
  );

  it('accepts exactly ৳1,000,000', () => {
    expect(variant({ price: '1000000' })).toMatchObject({ input: { pricePoysha: 100_000_000 } });
  });

  it('checks the price before the SKU', () => {
    expect(message(variant({ price: '', sku: '' }))).toMatch(/^Enter the price in taka/);
  });

  it('needs a SKU of at most 64 characters', () => {
    expect(message(variant({ sku: '' }))).toBe('Enter the SKU.');
    expect(message(variant({ sku: 'S'.repeat(65) }))).toBe(
      'The SKU is too long: keep it to 64 characters.',
    );
    expect(variant({ sku: 'S'.repeat(64) }).ok).toBe(true);
  });

  it('needs both names', () => {
    expect(message(variant({ nameEn: '' }))).toBe('Enter the English name.');
    expect(message(variant({ nameBn: '' }))).toBe('Enter the Bangla name.');
  });

  it('reads an original price that is higher than the selling price', () => {
    expect(variant({ compareAt: '1500' })).toMatchObject({
      ok: true,
      input: { pricePoysha: 125050, compareAtPricePoysha: 150000 },
    });
  });

  it.each(['1250.50', '1000', 'abc', '0'])(
    'refuses an original price of %j that does not exceed the price',
    (compareAt) => {
      expect(message(variant({ compareAt }))).toBe(
        'The original price must be higher than the selling price.',
      );
    },
  );

  it('refuses a weight that is not a whole number of grams', () => {
    for (const weightGrams of ['0', '2.5', 'heavy']) {
      expect(message(variant({ weightGrams }))).toBe(
        'The weight must be a whole number of 1 or more.',
      );
    }
  });

  it('needs the weight when the product is priced by weight', () => {
    expect(message(variant({}, 'WEIGHT'))).toBe(
      'A product sold by weight needs each variant’s weight in grams.',
    );
    expect(variant({ weightGrams: '500' }, 'WEIGHT')).toMatchObject({
      ok: true,
      input: { weightGrams: 500 },
    });
  });

  it('leaves the weight optional when priced by the item', () => {
    expect(variant({ weightGrams: '250' })).toMatchObject({ input: { weightGrams: 250 } });
  });

  it('needs a unit label of at most 40 characters', () => {
    expect(message(variant({ unitLabel: '' }))).toBe(
      'Enter the unit label, such as 500g or 1 piece.',
    );
    expect(message(variant({ unitLabel: 'u'.repeat(41) }))).toBe(
      'The unit label is too long: keep it to 40 characters.',
    );
  });

  it('names the original price before a missing weight and unit label', () => {
    expect(message(variant({ compareAt: '1', unitLabel: '' }, 'WEIGHT'))).toBe(
      'The original price must be higher than the selling price.',
    );
    expect(message(variant({ unitLabel: '' }, 'WEIGHT'))).toBe(
      'A product sold by weight needs each variant’s weight in grams.',
    );
  });
});

const CATEGORY = { slug: 'dates', nameEn: 'Dates', nameBn: 'খেজুর' };
const category = (over: Record<string, string> = {}) =>
  parseCategoryForm(form({ ...CATEGORY, ...over }));

describe('parseCategoryForm', () => {
  it('defaults the order to 0 and the optional fields to null', () => {
    expect(category()).toEqual({
      ok: true,
      input: {
        slug: 'dates',
        nameEn: 'Dates',
        nameBn: 'খেজুর',
        parentId: null,
        imageUrl: null,
        sortOrder: 0,
      },
    });
  });

  it('reads the parent, picture link and order', () => {
    expect(
      category({ parentId: ' p1 ', imageUrl: ' https://cdn.test/a.png ', sortOrder: '7' }),
    ).toMatchObject({
      ok: true,
      input: { parentId: 'p1', imageUrl: 'https://cdn.test/a.png', sortOrder: 7 },
    });
  });

  it('allows an order of 0', () => {
    expect(category({ sortOrder: '0' })).toMatchObject({ ok: true, input: { sortOrder: 0 } });
  });

  it.each(['-1', '1.5', 'first'])('refuses the order %j', (sortOrder) => {
    expect(message(category({ sortOrder }))).toBe('The order must be a whole number of 0 or more.');
  });

  it.each(['http://cdn.test/a.png', 'ftp://x', 'cdn.test/a.png', 'https://', 'https://a b'])(
    'refuses the picture link %j',
    (imageUrl) => {
      expect(message(category({ imageUrl }))).toBe('The image link must start with https://.');
    },
  );

  it('checks the slug, then the names, then the link, then the order', () => {
    expect(message(category({ slug: 'Bad', nameEn: '' }))).toMatch(/^The slug may hold/);
    expect(message(category({ nameEn: '', imageUrl: 'x', sortOrder: '-1' }))).toBe(
      'Enter the English name.',
    );
    expect(message(category({ imageUrl: 'x', sortOrder: '-1' }))).toBe(
      'The image link must start with https://.',
    );
  });
});
