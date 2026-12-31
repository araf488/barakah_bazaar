import { Controller, Delete, Get, HttpStatus, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { unwrapOrThrow } from '../../common/types/service-response';
import { WishlistConstants } from './wishlist.constants';
import { WishlistService } from './wishlist.service';
import { WishlistDto, WishlistStateDto } from './dto/wishlist.dto';

/**
 * The customer's own saved products. No path names a list: it is always the caller's, so there is
 * nothing to enumerate. Saving and removing may be repeated and end in the same state.
 */
@ApiTags('Wishlist')
@ApiBearerAuth()
@Controller(WishlistConstants.RouteBase)
export class WishlistController {
  constructor(
    private readonly wishlist: WishlistService,
    @InjectPinoLogger(WishlistController.name) private readonly logger: PinoLogger,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Saved products, newest first, priced live' })
  @ApiResponse({ status: HttpStatus.OK, type: WishlistDto })
  async list(@CurrentUser() user: AuthenticatedUser): Promise<WishlistDto> {
    try {
      return unwrapOrThrow(await this.wishlist.list(user));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in WishlistController.list');
      throw error;
    }
  }

  @Get(':slug')
  @ApiOperation({ summary: 'Whether a product is saved' })
  @ApiResponse({ status: HttpStatus.OK, type: WishlistStateDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'No such product' })
  async isSaved(
    @CurrentUser() user: AuthenticatedUser,
    @Param('slug') slug: string,
  ): Promise<WishlistStateDto> {
    try {
      return unwrapOrThrow(await this.wishlist.isSaved(user, slug));
    } catch (error) {
      this.logger.error({ err: error, slug }, 'Exception occurred in WishlistController.isSaved');
      throw error;
    }
  }

  @Put(':slug')
  @ApiOperation({ summary: 'Save a product' })
  @ApiResponse({ status: HttpStatus.OK, type: WishlistStateDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'No such product' })
  @ApiResponse({ status: HttpStatus.CONFLICT, description: 'The list is full' })
  async save(
    @CurrentUser() user: AuthenticatedUser,
    @Param('slug') slug: string,
  ): Promise<WishlistStateDto> {
    try {
      return unwrapOrThrow(await this.wishlist.save(user, slug));
    } catch (error) {
      this.logger.error({ err: error, slug }, 'Exception occurred in WishlistController.save');
      throw error;
    }
  }

  @Delete(':slug')
  @ApiOperation({ summary: 'Remove a product' })
  @ApiResponse({ status: HttpStatus.OK, type: WishlistStateDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'No such product' })
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('slug') slug: string,
  ): Promise<WishlistStateDto> {
    try {
      return unwrapOrThrow(await this.wishlist.remove(user, slug));
    } catch (error) {
      this.logger.error({ err: error, slug }, 'Exception occurred in WishlistController.remove');
      throw error;
    }
  }
}
