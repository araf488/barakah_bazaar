import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ErrorMessages } from '../../common/constants/error-messages.constants';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { unwrapOrThrow } from '../../common/types/service-response';
import { UserRole } from '../../infra/prisma/prisma-client';
import { StockLineDto } from './dto/inventory.dto';
import {
  BatchCostDto,
  SetBatchCostDto,
  SetReorderLevelDto,
  WriteOffBatchDto,
} from './dto/stock-correction.dto';
import { InventoryConstants } from './inventory.constants';
import { StockCorrectionService } from './stock-correction.service';

/** Corrections to one stock line or one batch. */
@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE)
@Controller(InventoryConstants.RouteBase)
export class StockCorrectionController {
  constructor(
    private readonly corrections: StockCorrectionService,
    @InjectPinoLogger(StockCorrectionController.name) private readonly logger: PinoLogger,
  ) {}

  @Post('batches/:batchId/write-off')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Throw away what is left of a batch, or part of it' })
  @ApiResponse({ status: HttpStatus.OK, type: StockLineDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'No such batch' })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'The batch holds fewer units, or open orders have reserved them',
  })
  async writeOff(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body() dto: WriteOffBatchDto,
  ): Promise<StockLineDto> {
    try {
      return unwrapOrThrow(
        await this.corrections.writeOffBatch(StockCorrectionController.require(user), batchId, dto),
      );
    } catch (error) {
      this.logger.error(
        { err: error, batchId },
        'Exception occurred in StockCorrectionController.writeOff',
      );
      throw error;
    }
  }

  /** Purchase cost can be entered with a delivery by WAREHOUSE, but only changed here. */
  @Patch('batches/:batchId/cost')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Set or correct what a batch cost' })
  @ApiResponse({ status: HttpStatus.OK, type: BatchCostDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'No such batch' })
  async setCost(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body() dto: SetBatchCostDto,
  ): Promise<BatchCostDto> {
    try {
      return unwrapOrThrow(
        await this.corrections.setBatchCost(StockCorrectionController.require(user), batchId, dto),
      );
    } catch (error) {
      this.logger.error(
        { err: error, batchId },
        'Exception occurred in StockCorrectionController.setCost',
      );
      throw error;
    }
  }

  @Patch('warehouses/:warehouseId/variants/:variantId/low-level')
  @ApiOperation({ summary: 'Set how few units count as low at one hub' })
  @ApiResponse({ status: HttpStatus.OK, type: StockLineDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'The hub never stocked it' })
  async setLowLevel(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('warehouseId', ParseUUIDPipe) warehouseId: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: SetReorderLevelDto,
  ): Promise<StockLineDto> {
    try {
      return unwrapOrThrow(
        await this.corrections.setReorderLevel(
          StockCorrectionController.require(user),
          warehouseId,
          variantId,
          dto,
        ),
      );
    } catch (error) {
      this.logger.error(
        { err: error, warehouseId, variantId },
        'Exception occurred in StockCorrectionController.setLowLevel',
      );
      throw error;
    }
  }

  private static require(user: AuthenticatedUser | undefined): AuthenticatedUser {
    if (!user) {
      throw new UnauthorizedException(ErrorMessages.MissingAccessToken);
    }
    return user;
  }
}
