import { Controller, Get, HttpStatus, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginatedResponseDto } from '../../common/dto/pagination.dto';
import { unwrapOrThrow } from '../../common/types/service-response';
import { UserRole } from '../../infra/prisma/prisma-client';
import { AdminCatalogQueryService } from './admin-catalog-query.service';
import { AdminConstants } from './admin.constants';
import {
  AdminCategoryDto,
  AdminProductDetailDto,
  AdminProductQueryDto,
  AdminProductSummaryDto,
} from './dto/admin-catalog-query.dto';

/**
 * The catalog's staff read side, beside the write controller and with the same roles. The public
 * catalog hides drafts and switched-off products, so without this staff could not find what they
 * had just created.
 */
@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN, UserRole.MARKETING)
@Controller(`${AdminConstants.RouteBase}/catalog`)
export class AdminCatalogQueryController {
  constructor(
    private readonly queries: AdminCatalogQueryService,
    @InjectPinoLogger(AdminCatalogQueryController.name) private readonly logger: PinoLogger,
  ) {}

  @Get('products')
  @ApiOperation({ summary: 'Every product, whatever its status, most recently changed first' })
  @ApiResponse({ status: HttpStatus.OK, type: PaginatedResponseDto })
  async listProducts(
    @Query() query: AdminProductQueryDto,
  ): Promise<PaginatedResponseDto<AdminProductSummaryDto>> {
    try {
      return unwrapOrThrow(await this.queries.listProducts(query));
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in AdminCatalogQueryController.listProducts',
      );
      throw error;
    }
  }

  @Get('products/:id')
  @ApiOperation({ summary: 'One product with every variant and image' })
  @ApiResponse({ status: HttpStatus.OK, type: AdminProductDetailDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'No such product' })
  async getProduct(@Param('id', ParseUUIDPipe) id: string): Promise<AdminProductDetailDto> {
    try {
      return unwrapOrThrow(await this.queries.getProduct(id));
    } catch (error) {
      this.logger.error(
        { err: error, productId: id },
        'Exception occurred in AdminCatalogQueryController.getProduct',
      );
      throw error;
    }
  }

  @Get('categories')
  @ApiOperation({ summary: 'Every category, inactive ones too, with its product count' })
  @ApiResponse({ status: HttpStatus.OK, type: [AdminCategoryDto] })
  async listCategories(): Promise<AdminCategoryDto[]> {
    try {
      return unwrapOrThrow(await this.queries.listCategories());
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in AdminCatalogQueryController.listCategories',
      );
      throw error;
    }
  }
}
