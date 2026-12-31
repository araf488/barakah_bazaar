import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { publishedProductWhere } from '../catalog/catalog.repository';

/** Saved products. Every query is scoped by the owner's id in its predicate. */
@Injectable()
export class WishlistRepository {
  constructor(
    private readonly prisma: PrismaService,
    @InjectPinoLogger(WishlistRepository.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * The product on show at this address; `undefined` when there is none, `null` when unreadable.
   * A draft counts as none: saving must not tell a customer that it exists.
   */
  async findProductId(slug: string): Promise<string | null | undefined> {
    try {
      const product = await this.prisma.product.findFirst({
        where: { slug, ...publishedProductWhere() },
        select: { id: true },
      });
      return product?.id;
    } catch (error) {
      this.logger.error(
        { err: error, slug },
        'Exception occurred in WishlistRepository.findProductId',
      );
      return null;
    }
  }

  /** Saved product ids, newest first. */
  async findProductIds(userId: string): Promise<string[] | null> {
    try {
      const rows = await this.prisma.wishlistItem.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }, { productId: 'asc' }],
        select: { productId: true },
      });
      return rows.map((row) => row.productId);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in WishlistRepository.findProductIds');
      return null;
    }
  }

  /** Saves a product; one already saved keeps its place. */
  async add(userId: string, productId: string): Promise<boolean> {
    try {
      await this.prisma.wishlistItem.upsert({
        where: { userId_productId: { userId, productId } },
        create: { userId, productId },
        update: {},
      });
      return true;
    } catch (error) {
      this.logger.error({ err: error, productId }, 'Exception occurred in WishlistRepository.add');
      return false;
    }
  }

  /** Forgets a product; one that was not saved is already as asked. */
  async remove(userId: string, productId: string): Promise<boolean> {
    try {
      await this.prisma.wishlistItem.deleteMany({ where: { userId, productId } });
      return true;
    } catch (error) {
      this.logger.error(
        { err: error, productId },
        'Exception occurred in WishlistRepository.remove',
      );
      return false;
    }
  }
}
