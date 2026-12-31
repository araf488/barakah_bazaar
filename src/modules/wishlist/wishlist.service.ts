import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  ErrorMessageTemplates,
  ErrorMessages,
  formatMessage,
} from '../../common/constants/error-messages.constants';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { ServiceResponse, serviceFail, serviceOk } from '../../common/types/service-response';
import { AuthService } from '../auth/auth.service';
import { CatalogService } from '../catalog/catalog.service';
import { WishlistConstants, WishlistMessages } from './wishlist.constants';
import { WishlistRepository } from './wishlist.repository';
import { WishlistDto, WishlistStateDto } from './dto/wishlist.dto';

/** Who is asking, about which product, and what they have saved so far. */
interface Target {
  userId: string;
  productId: string;
  savedIds: string[];
}

/**
 * Products a customer saved for later.
 *
 * Prices and stock come from the catalog on every read, so the list never shows a price from the
 * day something was saved. A product taken off sale is left out until it is back.
 */
@Injectable()
export class WishlistService {
  constructor(
    private readonly repository: WishlistRepository,
    private readonly catalog: CatalogService,
    private readonly authService: AuthService,
    @InjectPinoLogger(WishlistService.name) private readonly logger: PinoLogger,
  ) {}

  async list(user: AuthenticatedUser): Promise<ServiceResponse<WishlistDto>> {
    try {
      const owner = await this.authService.resolveActiveUserId(user);
      if (!owner.ok) {
        return owner;
      }

      const ids = await this.repository.findProductIds(owner.data);
      if (ids === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }

      const items = await this.catalog.listProductsByIds(ids);
      return items.ok ? serviceOk({ items: items.data }) : items;
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in WishlistService.list');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async isSaved(user: AuthenticatedUser, slug: string): Promise<ServiceResponse<WishlistStateDto>> {
    try {
      const target = await this.resolve(user, slug);
      return target.ok
        ? serviceOk({ saved: target.data.savedIds.includes(target.data.productId) })
        : target;
    } catch (error) {
      this.logger.error({ err: error, slug }, 'Exception occurred in WishlistService.isSaved');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async save(user: AuthenticatedUser, slug: string): Promise<ServiceResponse<WishlistStateDto>> {
    try {
      const target = await this.resolve(user, slug);
      if (!target.ok) {
        return target;
      }

      const { userId, productId, savedIds } = target.data;
      if (savedIds.includes(productId)) {
        return serviceOk({ saved: true });
      }

      if (savedIds.length >= WishlistConstants.MaxItems) {
        return serviceFail(
          HttpStatus.CONFLICT,
          formatMessage(WishlistMessages.FullTemplate, String(WishlistConstants.MaxItems)),
        );
      }

      return (await this.repository.add(userId, productId))
        ? serviceOk({ saved: true })
        : serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
    } catch (error) {
      this.logger.error({ err: error, slug }, 'Exception occurred in WishlistService.save');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async remove(user: AuthenticatedUser, slug: string): Promise<ServiceResponse<WishlistStateDto>> {
    try {
      const target = await this.resolve(user, slug);
      if (!target.ok) {
        return target;
      }

      return (await this.repository.remove(target.data.userId, target.data.productId))
        ? serviceOk({ saved: false })
        : serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
    } catch (error) {
      this.logger.error({ err: error, slug }, 'Exception occurred in WishlistService.remove');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  private async resolve(user: AuthenticatedUser, slug: string): Promise<ServiceResponse<Target>> {
    const owner = await this.authService.resolveActiveUserId(user);
    if (!owner.ok) {
      return owner;
    }

    const [productId, savedIds] = await Promise.all([
      this.repository.findProductId(slug),
      this.repository.findProductIds(owner.data),
    ]);

    if (productId === null || savedIds === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
    }

    if (productId === undefined) {
      return serviceFail(
        HttpStatus.NOT_FOUND,
        formatMessage(ErrorMessageTemplates.NotFound, WishlistConstants.ProductResourceName),
      );
    }

    return serviceOk({ userId: owner.data, productId, savedIds });
  }
}
