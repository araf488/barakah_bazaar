import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  ErrorMessageTemplates,
  ErrorMessages,
  formatMessage,
} from '../../common/constants/error-messages.constants';
import { PaginatedResponseDto, PaginationQueryDto } from '../../common/dto/pagination.dto';
import { Money } from '../../common/money/money';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { ServiceResponse, serviceFail, serviceOk } from '../../common/types/service-response';
import { UserRole } from '../../infra/prisma/prisma-client';
import { StockLineDto, StockQueryDto } from './dto/inventory.dto';
import {
  ProductStockDto,
  StockBatchDto,
  StockBatchQueryDto,
  StockHistoryDto,
  StockHistoryQueryDto,
  StockVariantDto,
} from './dto/stock-read.dto';
import { InventoryConstants } from './inventory.constants';
import {
  BatchRow,
  MovementRow,
  Page,
  ProductStock,
  StockReadRepository,
} from './stock-read.repository';

/** What the stock pages show. Changes to stock are in InventoryService and StockCorrectionService. */
@Injectable()
export class StockReadService {
  constructor(
    private readonly repository: StockReadRepository,
    @InjectPinoLogger(StockReadService.name) private readonly logger: PinoLogger,
  ) {}

  async listStock(
    query: StockQueryDto,
  ): Promise<ServiceResponse<PaginatedResponseDto<StockLineDto>>> {
    try {
      return StockReadService.paged(await this.repository.findPage(query), query, (line) => line);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in StockReadService.listStock');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async getProduct(productId: string): Promise<ServiceResponse<ProductStockDto>> {
    try {
      const found = await this.repository.findProduct(productId);

      if (found === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }

      if (found === undefined) {
        return serviceFail(
          HttpStatus.NOT_FOUND,
          formatMessage(ErrorMessageTemplates.NotFound, InventoryConstants.ProductResourceName),
        );
      }

      return serviceOk(StockReadService.toProduct(found));
    } catch (error) {
      this.logger.error(
        { err: error, productId },
        'Exception occurred in StockReadService.getProduct',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async listBatches(
    user: AuthenticatedUser,
    productId: string,
    query: StockBatchQueryDto,
  ): Promise<ServiceResponse<PaginatedResponseDto<StockBatchDto>>> {
    try {
      const now = new Date();
      const seesCost = user.role === UserRole.SUPER_ADMIN;

      return StockReadService.paged(
        await this.repository.findBatches(productId, query),
        query,
        (batch) => StockReadService.toBatch(batch, now, seesCost),
      );
    } catch (error) {
      this.logger.error(
        { err: error, productId },
        'Exception occurred in StockReadService.listBatches',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async listMovements(
    productId: string,
    query: StockHistoryQueryDto,
  ): Promise<ServiceResponse<PaginatedResponseDto<StockHistoryDto>>> {
    try {
      return StockReadService.paged(
        await this.repository.findMovements(productId, query),
        query,
        (movement) => StockReadService.toMovement(movement),
      );
    } catch (error) {
      this.logger.error(
        { err: error, productId },
        'Exception occurred in StockReadService.listMovements',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async searchVariants(search: string | undefined): Promise<ServiceResponse<StockVariantDto[]>> {
    try {
      const variants = await this.repository.searchVariants(
        search ?? '',
        InventoryConstants.VariantSearchLimit,
      );

      return variants === null
        ? serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable)
        : serviceOk(variants);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in StockReadService.searchVariants');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  // ── Mapping ───────────────────────────────────────────────────────────────

  private static paged<Row, Item>(
    page: Page<Row> | null,
    query: PaginationQueryDto,
    toItem: (row: Row) => Item,
  ): ServiceResponse<PaginatedResponseDto<Item>> {
    return page === null
      ? serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable)
      : serviceOk(
          PaginatedResponseDto.of(page.items.map(toItem), page.total, query.page, query.limit),
        );
  }

  private static toProduct({ product, lines }: ProductStock): ProductStockDto {
    const { publishedAt } = product;

    return {
      productId: product.id,
      nameEn: product.nameEn,
      storageType: product.storageType,
      isPerishable: product.isPerishable,
      shelfLifeHours: product.shelfLifeHours,
      isOnSale: product.isActive && publishedAt !== null && publishedAt <= new Date(),
      variants: product.variants.map(({ id, sku, nameEn, isActive }) => ({
        variantId: id,
        sku,
        nameEn,
        isActive,
      })),
      lines,
    };
  }

  /** The cost is left out, not blanked, for staff who may not see it. */
  private static toBatch(batch: BatchRow, now: Date, seesCost: boolean): StockBatchDto {
    return {
      id: batch.id,
      variantId: batch.variantId,
      sku: batch.variant.sku,
      variantNameEn: batch.variant.nameEn,
      warehouseId: batch.warehouseId,
      warehouseCode: batch.warehouse.code,
      batchCode: batch.batchCode,
      quantity: batch.quantity,
      receivedAt: batch.receivedAt,
      expiresAt: batch.expiresAt,
      isExpired: batch.expiresAt !== null && batch.expiresAt <= now,
      ...(seesCost ? { unitCostPoysha: StockReadService.toCost(batch.unitCostPoysha) } : {}),
    };
  }

  private static toCost(poysha: bigint | null): number | null {
    return poysha === null ? null : Money.toJsonNumber(poysha);
  }

  private static toMovement(movement: MovementRow): StockHistoryDto {
    return {
      id: movement.id,
      variantId: movement.variantId,
      sku: movement.variant.sku,
      variantNameEn: movement.variant.nameEn,
      warehouseCode: movement.warehouse.code,
      batchCode: movement.batch?.batchCode ?? null,
      delta: movement.delta,
      reason: movement.reason,
      note: movement.note,
      actorName: movement.actorName,
      createdAt: movement.createdAt,
    };
  }
}
