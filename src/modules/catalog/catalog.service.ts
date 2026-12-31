import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  ErrorMessageTemplates,
  ErrorMessages,
  formatMessage,
} from '../../common/constants/error-messages.constants';
import { PaginatedResponseDto } from '../../common/dto/pagination.dto';
import { ServiceResponse, serviceFail, serviceOk } from '../../common/types/service-response';
import { CatalogConstants } from './catalog.constants';
import { CatalogMapper } from './catalog.mapper';
import { CatalogRepository, ProductPage } from './catalog.repository';
import {
  CategoryResponseDto,
  ProductDetailDto,
  ProductListItemDto,
} from './dto/catalog-response.dto';
import { ProductQueryDto } from './dto/product-query.dto';

/**
 * Read-side catalog business logic.
 *
 * Reference implementation for every other module: the service owns rules and
 * error mapping, the repository owns queries, the mapper owns the wire shape,
 * and nothing throws — failures come back as a `ServiceResponse` the
 * controller turns into an HTTP status.
 */
@Injectable()
export class CatalogService {
  constructor(
    private readonly repository: CatalogRepository,
    @InjectPinoLogger(CatalogService.name) private readonly logger: PinoLogger,
  ) {}

  async getCategoryTree(): Promise<ServiceResponse<CategoryResponseDto[]>> {
    try {
      const categories = await this.repository.findActiveCategories();

      if (categories === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }

      return serviceOk(CatalogMapper.toCategoryTree(categories));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in CatalogService.getCategoryTree');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async listProducts(
    query: ProductQueryDto,
  ): Promise<ServiceResponse<PaginatedResponseDto<ProductListItemDto>>> {
    try {
      const term = query.search?.trim();

      // A search takes a different path entirely. Ranking lives in SQL, so the page is cut
      // from an ordered id list rather than from a Prisma orderBy that has no notion of
      // relevance — asking for "best match" and getting "newest" is worse than not offering it.
      if (term && term.length >= CatalogConstants.MinSearchTermLength) {
        return await this.searchProducts(term, query);
      }

      const page = await this.repository.findPublishedProducts(query);

      if (page === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }

      return serviceOk(await this.toPageDto(page, query));
    } catch (error) {
      this.logger.error(
        { err: error, categorySlug: query.categorySlug, page: query.page },
        'Exception occurred in CatalogService.listProducts',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /** The ranked path: which products match, best first, then the page the shopper asked for. */
  private async searchProducts(
    term: string,
    query: ProductQueryDto,
  ): Promise<ServiceResponse<PaginatedResponseDto<ProductListItemDto>>> {
    const ranked = await this.repository.searchProductIds(term);
    const page = ranked && (await this.repository.findRankedProducts(ranked, query));

    if (!page) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
    }

    return serviceOk(await this.toPageDto(page, query));
  }

  private async toPageDto(
    page: ProductPage,
    query: ProductQueryDto,
  ): Promise<PaginatedResponseDto<ProductListItemDto>> {
    const buyable = await this.repository.findBuyableVariants(page.items);
    const items = page.items.map((product) => CatalogMapper.toProductListItem(product, buyable));
    return PaginatedResponseDto.of(items, page.total, query.page, query.limit);
  }

  /** List items for these products, in the order given; one no longer on sale is left out. */
  async listProductsByIds(ids: string[]): Promise<ServiceResponse<ProductListItemDto[]>> {
    try {
      const products = await this.repository.findListedProductsByIds(ids);

      if (products === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }

      const buyable = await this.repository.findBuyableVariants(products);
      return serviceOk(
        products.map((product) => CatalogMapper.toProductListItem(product, buyable)),
      );
    } catch (error) {
      this.logger.error(
        { err: error, products: ids.length },
        'Exception occurred in CatalogService.listProductsByIds',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async getProductBySlug(slug: string): Promise<ServiceResponse<ProductDetailDto>> {
    try {
      const product = await this.repository.findPublishedProductBySlug(slug);

      if (product === null) {
        return serviceFail(
          HttpStatus.NOT_FOUND,
          formatMessage(ErrorMessageTemplates.NotFound, CatalogConstants.ProductResourceName),
        );
      }

      const buyable = await this.repository.findBuyableVariants([product]);
      return serviceOk(CatalogMapper.toProductDetail(product, buyable));
    } catch (error) {
      this.logger.error(
        { err: error, slug },
        'Exception occurred in CatalogService.getProductBySlug',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }
}
