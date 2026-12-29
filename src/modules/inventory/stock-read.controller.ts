import {
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ErrorMessages } from '../../common/constants/error-messages.constants';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginatedResponseDto } from '../../common/dto/pagination.dto';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { unwrapOrThrow } from '../../common/types/service-response';
import { UserRole } from '../../infra/prisma/prisma-client';
import { StockLineDto, StockQueryDto } from './dto/inventory.dto';
import {
  ProductStockDto,
  StockBatchDto,
  StockBatchQueryDto,
  StockHistoryDto,
  StockHistoryQueryDto,
  StockVariantDto,
  StockVariantQueryDto,
} from './dto/stock-read.dto';
import { InventoryConstants } from './inventory.constants';
import { StockReadService } from './stock-read.service';

/** What is on the shelves, for the people who run them. Nothing here changes stock. */
@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE)
@Controller(InventoryConstants.RouteBase)
export class StockReadController {
  constructor(
    private readonly stock: StockReadService,
    @InjectPinoLogger(StockReadController.name) private readonly logger: PinoLogger,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Stock levels, lowest first, or first to expire first' })
  @ApiResponse({ status: HttpStatus.OK, type: PaginatedResponseDto })
  async list(@Query() query: StockQueryDto): Promise<PaginatedResponseDto<StockLineDto>> {
    try {
      return unwrapOrThrow(await this.stock.listStock(query));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in StockReadController.list');
      throw error;
    }
  }

  @Get('variants')
  @ApiOperation({ summary: 'Packs a delivery can be booked for, drafts included' })
  @ApiResponse({ status: HttpStatus.OK, type: [StockVariantDto] })
  async variants(@Query() query: StockVariantQueryDto): Promise<StockVariantDto[]> {
    try {
      return unwrapOrThrow(await this.stock.searchVariants(query.search));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in StockReadController.variants');
      throw error;
    }
  }

  @Get('products/:productId')
  @ApiOperation({ summary: 'One product across its packs and hubs' })
  @ApiResponse({ status: HttpStatus.OK, type: ProductStockDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'No such product' })
  async product(@Param('productId', ParseUUIDPipe) productId: string): Promise<ProductStockDto> {
    try {
      return unwrapOrThrow(await this.stock.getProduct(productId));
    } catch (error) {
      this.logger.error(
        { err: error, productId },
        'Exception occurred in StockReadController.product',
      );
      throw error;
    }
  }

  @Get('products/:productId/batches')
  @ApiOperation({ summary: 'The deliveries a product is sold from, purchase cost for SUPER_ADMIN' })
  @ApiResponse({ status: HttpStatus.OK, type: PaginatedResponseDto })
  async batches(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Query() query: StockBatchQueryDto,
  ): Promise<PaginatedResponseDto<StockBatchDto>> {
    try {
      if (!user) {
        throw new UnauthorizedException(ErrorMessages.MissingAccessToken);
      }
      return unwrapOrThrow(await this.stock.listBatches(user, productId, query));
    } catch (error) {
      this.logger.error(
        { err: error, productId },
        'Exception occurred in StockReadController.batches',
      );
      throw error;
    }
  }

  @Get('products/:productId/movements')
  @ApiOperation({ summary: 'Who changed the count, when and why, newest first' })
  @ApiResponse({ status: HttpStatus.OK, type: PaginatedResponseDto })
  async movements(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Query() query: StockHistoryQueryDto,
  ): Promise<PaginatedResponseDto<StockHistoryDto>> {
    try {
      return unwrapOrThrow(await this.stock.listMovements(productId, query));
    } catch (error) {
      this.logger.error(
        { err: error, productId },
        'Exception occurred in StockReadController.movements',
      );
      throw error;
    }
  }
}
