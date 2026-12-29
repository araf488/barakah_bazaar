import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  ErrorMessageTemplates,
  ErrorMessages,
  formatMessage,
} from '../../common/constants/error-messages.constants';
import { endOfDhakaDay } from '../../common/time/dhaka-clock';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { ServiceResponse, serviceFail, serviceOk } from '../../common/types/service-response';
import { StorageType, StockMovementReason } from '../../infra/prisma/prisma-client';
import { AuthService } from '../auth/auth.service';
import { AdminCatalogRepository } from '../admin/admin-catalog.repository';
import {
  AdjustStockDto,
  ReceiveStockDto,
  StockLineDto,
  StockMovementDto,
} from './dto/inventory.dto';
import { InventoryConstants, InventoryMessages } from './inventory.constants';
import { InventoryRepository } from './inventory.repository';
import { removalRefused } from './stock-removal';

/**
 * Receipts and corrections of a count.
 *
 * Two rules do the real work here, and both exist because stock is money:
 * a correction always carries a reason, and stock promised to a checkout in progress may not
 * be removed by a warehouse adjustment. The repository decides the second under a lock; this
 * service turns its refusal into something a picker can act on.
 */
@Injectable()
export class InventoryService {
  constructor(
    private readonly repository: InventoryRepository,
    private readonly catalog: AdminCatalogRepository,
    private readonly authService: AuthService,
    @InjectPinoLogger(InventoryService.name) private readonly logger: PinoLogger,
  ) {}

  async receiveStock(
    user: AuthenticatedUser,
    dto: ReceiveStockDto,
  ): Promise<ServiceResponse<StockMovementDto>> {
    try {
      const actor = await this.authService.resolveActiveUserId(user);
      if (!actor.ok) {
        return actor;
      }

      const guard = await this.guardReceipt(dto);
      if (!guard.ok) {
        return guard;
      }

      const receipt = await this.repository.receive({
        warehouseId: dto.warehouseId,
        variantId: dto.variantId,
        quantity: dto.quantity,
        batchCode: dto.batchCode ?? null,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
        unitCostPoysha:
          dto.unitCostPoysha === undefined || dto.unitCostPoysha === null
            ? null
            : BigInt(dto.unitCostPoysha),
        note: dto.note ?? null,
        actorId: actor.data,
      });

      if (receipt === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }

      // The hub went out of service between the guard above and the locked write.
      if (receipt.kind === 'warehouse-inactive') {
        return serviceFail(HttpStatus.CONFLICT, InventoryMessages.WarehouseInactive);
      }

      const { batch } = receipt;
      return serviceOk({
        id: batch.id,
        delta: dto.quantity,
        reason: StockMovementReason.RECEIPT,
        note: dto.note ?? null,
        actorId: actor.data,
        referenceType: null,
        referenceId: null,
        createdAt: batch.createdAt,
      });
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in InventoryService.receiveStock');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async adjustStock(
    user: AuthenticatedUser,
    dto: AdjustStockDto,
  ): Promise<ServiceResponse<StockLineDto>> {
    try {
      const actor = await this.authService.resolveActiveUserId(user);
      if (!actor.ok) {
        return actor;
      }

      const adjusted = await this.repository.adjust({
        warehouseId: dto.warehouseId,
        variantId: dto.variantId,
        delta: dto.delta,
        reason: dto.reason,
        note: dto.note,
        actorId: actor.data,
      });

      if (adjusted === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }

      // The hub went out of service before the locked write; a positive adjustment is refused.
      if (adjusted.kind === 'warehouse-inactive') {
        return serviceFail(HttpStatus.CONFLICT, InventoryMessages.WarehouseInactiveForAdjustment);
      }

      return adjusted.kind === 'refused'
        ? removalRefused(adjusted.refusal, -dto.delta)
        : serviceOk(adjusted.line);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in InventoryService.adjustStock');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  // ── Guards ────────────────────────────────────────────────────────────────

  /**
   * Refuses an expiry further out than the product could possibly keep.
   *
   * Deliberately NOT a calculation of the expiry. Shelf life runs from production and stock
   * arrives partway through it, so `received + shelfLife` always overstates freshness —
   * computing the date would put a food-safety error in the dangerous direction. It is only
   * used as a ceiling: anything beyond it is a typed date that cannot be true. The ceiling runs to
   * the end of its Dhaka day, because a printed expiry date means the end of that day.
   */
  private static assertExpiryPlausible(
    product: { shelfLifeHours: number | null },
    expiresAt: string | null | undefined,
  ): ServiceResponse<void> | null {
    if (!expiresAt || product.shelfLifeHours === null) {
      return null;
    }

    const keepsUntil = new Date(Date.now() + product.shelfLifeHours * 60 * 60 * 1000);

    if (new Date(expiresAt) > endOfDhakaDay(keepsUntil)) {
      return serviceFail(
        HttpStatus.BAD_REQUEST,
        formatMessage(
          InventoryMessages.ExpiryBeyondShelfLifeTemplate,
          String(product.shelfLifeHours),
        ),
      );
    }

    return null;
  }

  /**
   * Refuses stock a hub cannot hold, or a hub that is out of service.
   *
   * Enforced at RECEIPT rather than only at checkout, because by checkout the frozen goods are
   * already sitting in a dry room. The delivery rules stop it being sold; this stops it
   * arriving.
   */
  private async assertHubCanStore(
    warehouseId: string,
    storageType: StorageType,
  ): Promise<ServiceResponse<void>> {
    const warehouse = await this.repository.findWarehouseById(warehouseId);

    if (warehouse === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
    }

    if (!warehouse) {
      return serviceFail(
        HttpStatus.NOT_FOUND,
        formatMessage(ErrorMessageTemplates.NotFound, InventoryConstants.WarehouseResourceName),
      );
    }

    // Checked here for a fast, clear answer; `InventoryRepository.receive` re-checks under the
    // lifecycle lock, which is what actually keeps stock out of an inactive hub.
    if (!warehouse.isActive) {
      return serviceFail(HttpStatus.CONFLICT, InventoryMessages.WarehouseInactive);
    }

    if (!warehouse.storageTypes.includes(storageType)) {
      return serviceFail(
        HttpStatus.CONFLICT,
        formatMessage(InventoryMessages.StorageNotSupportedTemplate, storageType),
      );
    }

    return serviceOk<void>(undefined);
  }

  private async guardReceipt(dto: ReceiveStockDto): Promise<ServiceResponse<void>> {
    const variant = await this.catalog.findVariantById(dto.variantId);

    if (variant === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
    }

    if (variant === undefined || !variant.isActive) {
      return serviceFail(HttpStatus.BAD_REQUEST, InventoryMessages.VariantUnavailable);
    }

    const product = await this.catalog.findProductById(variant.productId);

    if (!product) {
      return serviceFail(HttpStatus.BAD_REQUEST, InventoryMessages.VariantUnavailable);
    }

    // A perishable batch with no expiry cannot be picked first-expiry-first-out, which is the
    // one thing this module exists to do.
    if (product.isPerishable && !dto.expiresAt) {
      return serviceFail(HttpStatus.BAD_REQUEST, InventoryMessages.ExpiryRequired);
    }

    if (dto.expiresAt && new Date(dto.expiresAt).getTime() <= Date.now()) {
      return serviceFail(HttpStatus.BAD_REQUEST, InventoryMessages.ExpiryInPast);
    }

    const implausible = InventoryService.assertExpiryPlausible(product, dto.expiresAt);
    if (implausible) {
      return implausible;
    }

    return await this.assertHubCanStore(dto.warehouseId, product.storageType);
  }
}
