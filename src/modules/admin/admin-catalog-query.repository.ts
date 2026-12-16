import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Prisma } from '../../infra/prisma/prisma-client';
import { PrismaService } from '../../infra/prisma/prisma.service';

/** What one row of the staff product list needs: its category's name, prices, first image. */
const productSummaryInclude = {
  category: { select: { nameEn: true } },
  variants: { where: { isActive: true }, select: { pricePoysha: true } },
  images: {
    orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
    take: 1,
    select: { url: true },
  },
} satisfies Prisma.ProductInclude;

/** The edit screen: every variant, active or not, default first; every image, primary first. */
const productDetailInclude = {
  category: { select: { nameEn: true } },
  variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] },
  images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] },
} satisfies Prisma.ProductInclude;

export type ProductSummaryRow = Prisma.ProductGetPayload<{ include: typeof productSummaryInclude }>;
export type ProductDetailRow = Prisma.ProductGetPayload<{ include: typeof productDetailInclude }>;
export type CategoryRow = Prisma.CategoryGetPayload<{
  include: { _count: { select: { products: true } } };
}>;

export interface ProductSummaryPage {
  items: ProductSummaryRow[];
  total: number;
}

/**
 * The catalog's staff read side. The public catalog shows only live products; staff also need
 * drafts, scheduled and switched-off ones, and every variant, to edit them.
 *
 * Every method answers `null` when the database could not be read; a missing row is `undefined`.
 */
@Injectable()
export class AdminCatalogQueryRepository {
  constructor(
    private readonly prisma: PrismaService,
    @InjectPinoLogger(AdminCatalogQueryRepository.name) private readonly logger: PinoLogger,
  ) {}

  async findProductPage(
    where: Prisma.ProductWhereInput,
    skip: number,
    take: number,
  ): Promise<ProductSummaryPage | null> {
    try {
      const [items, total] = await this.prisma.$transaction([
        this.prisma.product.findMany({
          where,
          include: productSummaryInclude,
          orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          skip,
          take,
        }),
        this.prisma.product.count({ where }),
      ]);
      return { items, total };
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in AdminCatalogQueryRepository.findProductPage',
      );
      return null;
    }
  }

  async findProductDetail(id: string): Promise<ProductDetailRow | null | undefined> {
    try {
      return (
        (await this.prisma.product.findUnique({ where: { id }, include: productDetailInclude })) ??
        undefined
      );
    } catch (error) {
      this.logger.error(
        { err: error, productId: id },
        'Exception occurred in AdminCatalogQueryRepository.findProductDetail',
      );
      return null;
    }
  }

  /** Every category, inactive ones too, in the order the storefront sorts them. */
  async findCategories(): Promise<CategoryRow[] | null> {
    try {
      return await this.prisma.category.findMany({
        include: { _count: { select: { products: true } } },
        orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
      });
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in AdminCatalogQueryRepository.findCategories',
      );
      return null;
    }
  }
}
