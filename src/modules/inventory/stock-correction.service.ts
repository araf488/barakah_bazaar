import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  ErrorMessageTemplates,
  ErrorMessages,
  formatMessage,
} from '../../common/constants/error-messages.constants';
import { Money } from '../../common/money/money';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { ServiceResponse, serviceFail, serviceOk } from '../../common/types/service-response';
import { Prisma } from '../../infra/prisma/prisma-client';
import { AdminAuditEntities } from '../admin/admin.constants';
import { AuditLogWriteData } from '../admin/audit-log.repository';
import { AuthService } from '../auth/auth.service';
import { StockLineDto } from './dto/inventory.dto';
import {
  BatchCostDto,
  SetBatchCostDto,
  SetReorderLevelDto,
  WriteOffBatchDto,
} from './dto/stock-correction.dto';
import {
  InventoryAuditActions,
  InventoryConstants,
  InventoryMessages,
} from './inventory.constants';
import { StockCorrectionRepository, WriteOffResult } from './stock-correction.repository';
import { removalRefused } from './stock-removal';

/** Writing off a batch, the low-stock level, and a purchase cost learned after the delivery. */
@Injectable()
export class StockCorrectionService {
  constructor(
    private readonly repository: StockCorrectionRepository,
    private readonly authService: AuthService,
    @InjectPinoLogger(StockCorrectionService.name) private readonly logger: PinoLogger,
  ) {}

  async writeOffBatch(
    user: AuthenticatedUser,
    batchId: string,
    dto: WriteOffBatchDto,
  ): Promise<ServiceResponse<StockLineDto>> {
    try {
      const actor = await this.authService.resolveActiveUserId(user);
      if (!actor.ok) {
        return actor;
      }

      return StockCorrectionService.toWriteOffResponse(
        await this.repository.writeOffBatch({
          batchId,
          reason: dto.reason,
          quantity: dto.quantity ?? null,
          note: dto.note ?? null,
          actorId: actor.data,
        }),
      );
    } catch (error) {
      this.logger.error(
        { err: error, batchId },
        'Exception occurred in StockCorrectionService.writeOffBatch',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async setReorderLevel(
    user: AuthenticatedUser,
    warehouseId: string,
    variantId: string,
    { reorderLevel }: SetReorderLevelDto,
  ): Promise<ServiceResponse<StockLineDto>> {
    try {
      const actor = await this.authService.resolveActiveUserId(user);
      if (!actor.ok) {
        return actor;
      }

      const line = await this.repository.setReorderLevel(
        warehouseId,
        variantId,
        reorderLevel,
        (before) =>
          StockCorrectionService.auditRow(actor.data, user, {
            action: InventoryAuditActions.LowLevelChanged,
            variantId,
            before: { warehouseId, reorderLevel: before },
            after: { warehouseId, reorderLevel },
          }),
      );

      if (line === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }

      return line === undefined
        ? serviceFail(HttpStatus.NOT_FOUND, InventoryMessages.NoStockLine)
        : serviceOk(line);
    } catch (error) {
      this.logger.error(
        { err: error, warehouseId, variantId },
        'Exception occurred in StockCorrectionService.setReorderLevel',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async setBatchCost(
    user: AuthenticatedUser,
    batchId: string,
    { unitCostPoysha }: SetBatchCostDto,
  ): Promise<ServiceResponse<BatchCostDto>> {
    try {
      const actor = await this.authService.resolveActiveUserId(user);
      if (!actor.ok) {
        return actor;
      }

      const batch = await this.repository.setBatchCost(
        batchId,
        unitCostPoysha === null ? null : BigInt(unitCostPoysha),
        (before, { variantId, warehouseId }) =>
          StockCorrectionService.auditRow(actor.data, user, {
            action: InventoryAuditActions.BatchCostChanged,
            variantId,
            before: { batchId, warehouseId, unitCostPoysha: StockCorrectionService.toCost(before) },
            after: { batchId, warehouseId, unitCostPoysha },
          }),
      );

      if (batch === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }

      return batch === undefined
        ? StockCorrectionService.noSuchBatch()
        : serviceOk({ id: batch.id, unitCostPoysha });
    } catch (error) {
      this.logger.error(
        { err: error, batchId },
        'Exception occurred in StockCorrectionService.setBatchCost',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  // ── Mapping ───────────────────────────────────────────────────────────────

  private static toWriteOffResponse(result: WriteOffResult): ServiceResponse<StockLineDto> {
    if (result === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
    }

    if (result === undefined) {
      return StockCorrectionService.noSuchBatch();
    }

    switch (result.kind) {
      case 'batch-short':
        return serviceFail(
          HttpStatus.CONFLICT,
          formatMessage(InventoryMessages.BatchShortTemplate, String(result.left)),
        );
      case 'refused':
        return removalRefused(result.refusal, result.units);
      default:
        return serviceOk(result.line);
    }
  }

  private static noSuchBatch(): ServiceResponse<never> {
    return serviceFail(
      HttpStatus.NOT_FOUND,
      formatMessage(ErrorMessageTemplates.NotFound, InventoryConstants.BatchResourceName),
    );
  }

  private static toCost(poysha: bigint | null): number | null {
    return poysha === null ? null : Money.toJsonNumber(poysha);
  }

  /** Filed under the variant, which is what the activity feed can name and link. */
  private static auditRow(
    actorId: string,
    user: AuthenticatedUser,
    entry: {
      action: string;
      variantId: string;
      before: Prisma.InputJsonObject;
      after: Prisma.InputJsonObject;
    },
  ): AuditLogWriteData {
    return {
      actorId,
      // Phone-only accounts carry an empty email, not a missing one.
      actorEmail: user.email || null,
      actorRole: user.role,
      action: entry.action,
      entityType: AdminAuditEntities.ProductVariant,
      entityId: entry.variantId,
      before: entry.before,
      after: entry.after,
      requestId: null,
    };
  }
}
