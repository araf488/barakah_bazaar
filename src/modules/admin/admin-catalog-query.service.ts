import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  ErrorMessageTemplates,
  ErrorMessages,
  formatMessage,
} from '../../common/constants/error-messages.constants';
import { PaginatedResponseDto } from '../../common/dto/pagination.dto';
import { ServiceResponse, serviceFail, serviceOk } from '../../common/types/service-response';
import { Prisma } from '../../infra/prisma/prisma-client';
import { AdminCatalogQueryMapper } from './admin-catalog-query.mapper';
import { AdminCatalogQueryRepository } from './admin-catalog-query.repository';
import { AdminConstants } from './admin.constants';
import {
  AdminCategoryDto,
  AdminProductDetailDto,
  AdminProductQueryDto,
  AdminProductSummaryDto,
  ProductListingStatus,
} from './dto/admin-catalog-query.dto';

/** The read side of the catalog for staff: every product and category, whatever its status. */
@Injectable()
export class AdminCatalogQueryService {
  constructor(
    private readonly repository: AdminCatalogQueryRepository,
    @InjectPinoLogger(AdminCatalogQueryService.name) private readonly logger: PinoLogger,
  ) {}

  async listProducts(
    query: AdminProductQueryDto,
  ): Promise<ServiceResponse<PaginatedResponseDto<AdminProductSummaryDto>>> {
    try {
      const now = new Date();
      const where: Prisma.ProductWhereInput = {
        ...(query.categoryId ? { categoryId: query.categoryId } : {}),
        ...(query.status ? AdminCatalogQueryService.statusFilter(query.status, now) : {}),
        ...(query.search ? { OR: AdminCatalogQueryService.searchFilter(query.search) } : {}),
      };
      const page = await this.repository.findProductPage(where, query.skip, query.limit);
      if (page === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }
      return serviceOk(
        PaginatedResponseDto.of(
          page.items.map((row) => AdminCatalogQueryMapper.toSummary(row, now)),
          page.total,
          query.page,
          query.limit,
        ),
      );
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in AdminCatalogQueryService.listProducts',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async getProduct(id: string): Promise<ServiceResponse<AdminProductDetailDto>> {
    try {
      const row = await this.repository.findProductDetail(id);
      if (row === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }
      if (row === undefined) {
        return serviceFail(
          HttpStatus.NOT_FOUND,
          formatMessage(ErrorMessageTemplates.NotFound, AdminConstants.ProductResourceName),
        );
      }
      return serviceOk(AdminCatalogQueryMapper.toDetail(row, new Date()));
    } catch (error) {
      this.logger.error(
        { err: error, productId: id },
        'Exception occurred in AdminCatalogQueryService.getProduct',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async listCategories(): Promise<ServiceResponse<AdminCategoryDto[]>> {
    try {
      const rows = await this.repository.findCategories();
      if (rows === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }
      return serviceOk(rows.map((row) => AdminCatalogQueryMapper.toCategory(row)));
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in AdminCatalogQueryService.listCategories',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /** The `where` for each listing status; the same rules `AdminCatalogQueryMapper.statusOf` reads. */
  private static statusFilter(status: ProductListingStatus, now: Date): Prisma.ProductWhereInput {
    switch (status) {
      case ProductListingStatus.Published:
        return { isActive: true, publishedAt: { lte: now } };
      case ProductListingStatus.Scheduled:
        return { isActive: true, publishedAt: { gt: now } };
      case ProductListingStatus.Draft:
        return { isActive: true, publishedAt: null };
      case ProductListingStatus.Inactive:
      default:
        return { isActive: false };
    }
  }

  /** Names in either language and the slug, case ignored, or any variant's SKU. */
  private static searchFilter(search: string): Prisma.ProductWhereInput[] {
    return [
      { nameEn: { contains: search, mode: 'insensitive' } },
      { nameBn: { contains: search, mode: 'insensitive' } },
      { slug: { contains: search, mode: 'insensitive' } },
      { variants: { some: { sku: { contains: search, mode: 'insensitive' } } } },
    ];
  }
}
