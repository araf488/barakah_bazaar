import { HttpStatus } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../test/support/mocks';
import { PricingMode, StorageType } from '../../infra/prisma/prisma-client';
import { AdminCatalogQueryRepository } from './admin-catalog-query.repository';
import { AdminCatalogQueryService } from './admin-catalog-query.service';
import { AdminProductQueryDto, ProductListingStatus } from './dto/admin-catalog-query.dto';

const NOW = new Date('2026-12-16T06:00:00.000Z');
const UPDATED = new Date('2026-12-15T06:00:00.000Z');

const product = (overrides: Record<string, unknown> = {}) => ({
  id: 'p1',
  slug: 'ajwa-dates',
  nameEn: 'Ajwa Dates',
  nameBn: 'আজওয়া খেজুর',
  descriptionEn: 'Soft dates.',
  descriptionBn: null,
  categoryId: 'c1',
  brand: null,
  pricingMode: PricingMode.UNIT,
  isPerishable: false,
  shelfLifeHours: null,
  storageType: StorageType.AMBIENT,
  maxDeliveryDistanceKm: null,
  isActive: true,
  publishedAt: new Date('2026-12-01T00:00:00.000Z'),
  createdAt: UPDATED,
  updatedAt: UPDATED,
  ratingSum: 0,
  ratingCount: 0,
  category: { nameEn: 'Dates' },
  ...overrides,
});

const variant = (overrides: Record<string, unknown> = {}) => ({
  id: 'v1',
  productId: 'p1',
  sku: 'AJWA-500',
  nameEn: '500g',
  nameBn: '৫০০ গ্রাম',
  pricePoysha: 125000n,
  compareAtPricePoysha: null,
  weightGrams: null,
  unitLabel: '500g',
  isDefault: true,
  isActive: true,
  createdAt: UPDATED,
  updatedAt: UPDATED,
  ...overrides,
});

const query = (overrides: Partial<AdminProductQueryDto> = {}) =>
  Object.assign(new AdminProductQueryDto(), overrides);

describe('AdminCatalogQueryService', () => {
  let repository: {
    findProductPage: jest.Mock;
    findProductDetail: jest.Mock;
    findCategories: jest.Mock;
  };
  let logger: jest.Mocked<PinoLogger>;
  let service: AdminCatalogQueryService;

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    repository = {
      findProductPage: jest.fn().mockResolvedValue({ items: [], total: 0 }),
      findProductDetail: jest.fn(),
      findCategories: jest.fn().mockResolvedValue([]),
    };
    logger = createMockLogger();
    service = new AdminCatalogQueryService(
      repository as unknown as AdminCatalogQueryRepository,
      logger,
    );
  });
  afterEach(() => jest.useRealTimers());

  const where = () => repository.findProductPage.mock.calls[0][0] as Record<string, unknown>;

  describe('listProducts', () => {
    it('lists every product, whatever its status, when nothing is filtered', async () => {
      await service.listProducts(query());

      expect(where()).toEqual({});
      expect(repository.findProductPage).toHaveBeenCalledWith({}, 0, 20);
    });

    it.each([
      [ProductListingStatus.Published, { isActive: true, publishedAt: { lte: NOW } }],
      [ProductListingStatus.Scheduled, { isActive: true, publishedAt: { gt: NOW } }],
      [ProductListingStatus.Draft, { isActive: true, publishedAt: null }],
      [ProductListingStatus.Inactive, { isActive: false }],
    ])('filters %s products', async (status, filter) => {
      await service.listProducts(query({ status }));

      expect(where()).toEqual(filter);
    });

    it('searches names, slug and SKUs, case ignored, beside a category filter', async () => {
      await service.listProducts(query({ search: 'ajwa', categoryId: 'c1' }));

      expect(where()).toEqual({
        categoryId: 'c1',
        OR: [
          { nameEn: { contains: 'ajwa', mode: 'insensitive' } },
          { nameBn: { contains: 'ajwa', mode: 'insensitive' } },
          { slug: { contains: 'ajwa', mode: 'insensitive' } },
          { variants: { some: { sku: { contains: 'ajwa', mode: 'insensitive' } } } },
        ],
      });
    });

    it('maps each row with its status, cheapest active price, variant count and first image', async () => {
      repository.findProductPage.mockResolvedValue({
        items: [
          product({
            publishedAt: null,
            variants: [{ pricePoysha: 125000n }, { pricePoysha: 65000n }],
            images: [{ url: 'https://img/ajwa.webp' }],
          }),
        ],
        total: 1,
      });

      const result = await service.listProducts(query());

      expect(result).toEqual({
        ok: true,
        data: {
          items: [
            {
              id: 'p1',
              slug: 'ajwa-dates',
              nameEn: 'Ajwa Dates',
              nameBn: 'আজওয়া খেজুর',
              categoryId: 'c1',
              categoryNameEn: 'Dates',
              status: ProductListingStatus.Draft,
              variantCount: 2,
              fromPricePoysha: 65000,
              imageUrl: 'https://img/ajwa.webp',
              updatedAt: UPDATED,
            },
          ],
          meta: { page: 1, limit: 20, totalItems: 1, totalPages: 1, hasNextPage: false },
        },
      });
    });

    it('has no price or image for a product without active variants or pictures', async () => {
      repository.findProductPage.mockResolvedValue({
        items: [product({ variants: [], images: [] })],
        total: 1,
      });

      const result = await service.listProducts(query());

      expect(result.ok && result.data.items[0]).toMatchObject({
        fromPricePoysha: null,
        imageUrl: null,
        variantCount: 0,
      });
    });

    it('reports 503 when the page cannot be read, and 500 when it throws', async () => {
      repository.findProductPage.mockResolvedValueOnce(null);
      await expect(service.listProducts(query())).resolves.toMatchObject({
        status: HttpStatus.SERVICE_UNAVAILABLE,
      });

      repository.findProductPage.mockRejectedValueOnce(new Error('boom'));
      await expect(service.listProducts(query())).resolves.toMatchObject({
        status: HttpStatus.INTERNAL_SERVER_ERROR,
      });
      expect(logger.error).toHaveBeenCalled();
    });
  });

  describe('getProduct', () => {
    it('shows every variant, inactive ones too, with prices as numbers', async () => {
      repository.findProductDetail.mockResolvedValue(
        product({
          publishedAt: new Date('2026-12-20T00:00:00.000Z'),
          variants: [
            variant(),
            variant({
              id: 'v2',
              sku: 'AJWA-1KG',
              isDefault: false,
              isActive: false,
              compareAtPricePoysha: 260000n,
              pricePoysha: 240000n,
            }),
          ],
          images: [],
        }),
      );

      const result = await service.getProduct('p1');

      expect(result.ok && result.data.status).toBe(ProductListingStatus.Scheduled);
      expect(result.ok && result.data.variants).toEqual([
        expect.objectContaining({
          id: 'v1',
          pricePoysha: 125000,
          compareAtPricePoysha: null,
          isActive: true,
        }),
        expect.objectContaining({
          id: 'v2',
          pricePoysha: 240000,
          compareAtPricePoysha: 260000,
          isActive: false,
        }),
      ]);
      expect(JSON.stringify(result)).not.toContain('ratingSum');
    });

    it('answers 404 for a product that does not exist, 503 when it cannot be read', async () => {
      repository.findProductDetail.mockResolvedValueOnce(undefined);
      await expect(service.getProduct('missing')).resolves.toMatchObject({
        status: HttpStatus.NOT_FOUND,
      });

      repository.findProductDetail.mockResolvedValueOnce(null);
      await expect(service.getProduct('p1')).resolves.toMatchObject({
        status: HttpStatus.SERVICE_UNAVAILABLE,
      });
    });

    it('logs with the product id when it throws', async () => {
      repository.findProductDetail.mockRejectedValueOnce(new Error('boom'));

      await expect(service.getProduct('p1')).resolves.toMatchObject({
        status: HttpStatus.INTERNAL_SERVER_ERROR,
      });
      expect(logger.error.mock.calls[0][0]).toMatchObject({ productId: 'p1' });
    });
  });

  describe('listCategories', () => {
    it('lists every category with its product count', async () => {
      repository.findCategories.mockResolvedValue([
        {
          id: 'c1',
          slug: 'dates',
          nameEn: 'Dates',
          nameBn: 'খেজুর',
          parentId: null,
          imageUrl: null,
          sortOrder: 1,
          isActive: false,
          createdAt: UPDATED,
          updatedAt: UPDATED,
          _count: { products: 3 },
        },
      ]);

      await expect(service.listCategories()).resolves.toEqual({
        ok: true,
        data: [
          {
            id: 'c1',
            slug: 'dates',
            nameEn: 'Dates',
            nameBn: 'খেজুর',
            parentId: null,
            imageUrl: null,
            sortOrder: 1,
            isActive: false,
            productCount: 3,
          },
        ],
      });
    });

    it('reports 503 when the categories cannot be read', async () => {
      repository.findCategories.mockResolvedValue(null);

      await expect(service.listCategories()).resolves.toMatchObject({
        status: HttpStatus.SERVICE_UNAVAILABLE,
      });
    });
  });
});
