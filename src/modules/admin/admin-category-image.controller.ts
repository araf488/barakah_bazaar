import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ErrorMessages } from '../../common/constants/error-messages.constants';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { unwrapOrThrow } from '../../common/types/service-response';
import { Category, UserRole } from '../../infra/prisma/prisma-client';
import { AdminCategoryImageService } from './admin-category-image.service';
import { AdminConstants } from './admin.constants';
import {
  ImageUploadUrlDto,
  ImageUploadUrlResponseDto,
  RegisterUploadDto,
} from './dto/product-image.dto';

/** A category's picture. The same roles as the rest of the catalog's write side. */
@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN, UserRole.MARKETING)
@Controller(`${AdminConstants.RouteBase}/catalog/categories/:id/image`)
export class AdminCategoryImageController {
  constructor(
    private readonly imageService: AdminCategoryImageService,
    @InjectPinoLogger(AdminCategoryImageController.name) private readonly logger: PinoLogger,
  ) {}

  @Post('upload-url')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get a signed URL for a category picture upload' })
  @ApiResponse({ status: HttpStatus.OK, type: ImageUploadUrlResponseDto })
  @ApiResponse({ status: HttpStatus.SERVICE_UNAVAILABLE, description: 'Storage not configured' })
  async createUploadUrl(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ImageUploadUrlDto,
  ): Promise<ImageUploadUrlResponseDto> {
    try {
      return unwrapOrThrow(
        await this.imageService.createUploadUrl(
          AdminCategoryImageController.require(user),
          id,
          dto,
        ),
      );
    } catch (error) {
      this.logger.error(
        { err: error, categoryId: id },
        'Exception occurred in AdminCategoryImageController.createUploadUrl',
      );
      throw error;
    }
  }

  @Put()
  @ApiOperation({ summary: 'Show an uploaded picture; the one before it is deleted' })
  @ApiResponse({ status: HttpStatus.OK })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Object path is not this category's",
  })
  @ApiResponse({ status: HttpStatus.BAD_GATEWAY, description: 'The old file was not deleted' })
  async setImage(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RegisterUploadDto,
  ): Promise<Category> {
    try {
      return unwrapOrThrow(
        await this.imageService.setImage(AdminCategoryImageController.require(user), id, dto),
      );
    } catch (error) {
      this.logger.error(
        { err: error, categoryId: id },
        'Exception occurred in AdminCategoryImageController.setImage',
      );
      throw error;
    }
  }

  @Delete()
  @ApiOperation({ summary: 'Remove the picture and its file' })
  @ApiResponse({ status: HttpStatus.OK })
  @ApiResponse({ status: HttpStatus.BAD_GATEWAY, description: 'The file was not deleted' })
  async removeImage(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<Category> {
    try {
      return unwrapOrThrow(
        await this.imageService.removeImage(AdminCategoryImageController.require(user), id),
      );
    } catch (error) {
      this.logger.error(
        { err: error, categoryId: id },
        'Exception occurred in AdminCategoryImageController.removeImage',
      );
      throw error;
    }
  }

  /** Guard-order safety net; none of these routes are `@Public()`. */
  private static require(user: AuthenticatedUser | undefined): AuthenticatedUser {
    if (!user) {
      throw new UnauthorizedException(ErrorMessages.MissingAccessToken);
    }
    return user;
  }
}
