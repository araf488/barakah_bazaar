import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  ParseUUIDPipe,
  Patch,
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
import { AdminConstants } from './admin.constants';
import { AdminUserService } from './admin-user.service';
import {
  AdminUserDetailDto,
  AdminUserDto,
  AdminUserQueryDto,
  ChangeRoleDto,
  CreateCustomerDto,
  CustomerCreatedDto,
  CustomerOrderDto,
} from './dto/admin-user.dto';

/**
 * Staff and customer accounts.
 *
 * Roles differ per route on purpose. SUPPORT needs to find a customer and disable a
 * fraudulent account, so it shares the reads and the enable/disable routes; the service refuses
 * it a staff account on all of them. It must not be able to grant itself SUPER_ADMIN, so the role change
 * is SUPER_ADMIN only — that route is the privilege-escalation path and is guarded accordingly.
 * So are the two routes that act on a staff member's sign-in.
 */
@ApiTags('Admin')
@ApiBearerAuth()
@Controller(`${AdminConstants.RouteBase}/users`)
export class AdminUserController {
  constructor(
    private readonly userService: AdminUserService,
    @InjectPinoLogger(AdminUserController.name) private readonly logger: PinoLogger,
  ) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.SUPPORT)
  @ApiOperation({ summary: 'Search customers and staff; SUPPORT finds customers only' })
  @ApiResponse({ status: HttpStatus.OK, type: PaginatedResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'SUPPORT asking for staff' })
  async list(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Query() query: AdminUserQueryDto,
  ): Promise<PaginatedResponseDto<AdminUserDto>> {
    try {
      return unwrapOrThrow(
        await this.userService.listUsers(AdminUserController.require(user), query),
      );
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in AdminUserController.list');
      throw error;
    }
  }

  @Get(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.SUPPORT)
  @ApiOperation({ summary: 'One account, with its email and two-step sign-in state' })
  @ApiResponse({ status: HttpStatus.OK, type: AdminUserDetailDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'SUPPORT asking for a staff account' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND })
  async get(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AdminUserDetailDto> {
    try {
      return unwrapOrThrow(await this.userService.getUser(AdminUserController.require(user), id));
    } catch (error) {
      this.logger.error(
        { err: error, targetId: id },
        'Exception occurred in AdminUserController.get',
      );
      throw error;
    }
  }

  @Get(':id/orders')
  @Roles(UserRole.SUPER_ADMIN, UserRole.SUPPORT)
  @ApiOperation({ summary: "The account's last 10 orders: number, date, status and total" })
  @ApiResponse({ status: HttpStatus.OK, type: [CustomerOrderDto] })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'SUPPORT asking for a staff account' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND })
  async orders(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CustomerOrderDto[]> {
    try {
      return unwrapOrThrow(
        await this.userService.listRecentOrders(AdminUserController.require(user), id),
      );
    } catch (error) {
      this.logger.error(
        { err: error, targetId: id },
        'Exception occurred in AdminUserController.orders',
      );
      throw error;
    }
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.SUPER_ADMIN, UserRole.SUPPORT)
  @ApiOperation({
    summary: 'Create a customer account; the customer is emailed a link to set a password',
  })
  @ApiResponse({ status: HttpStatus.CREATED, type: CustomerCreatedDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Invalid payload' })
  @ApiResponse({ status: HttpStatus.CONFLICT, description: 'An account already exists' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN })
  @ApiResponse({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    description: 'Database fault, or the audit row could not be recorded',
  })
  async create(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Body() dto: CreateCustomerDto,
  ): Promise<CustomerCreatedDto> {
    try {
      return unwrapOrThrow(
        await this.userService.createCustomer(AdminUserController.require(user), dto),
      );
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in AdminUserController.create');
      throw error;
    }
  }

  @Patch(':id/disable')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.SUPER_ADMIN, UserRole.SUPPORT)
  @ApiOperation({ summary: 'Disable an account and end its sessions, from the next request' })
  @ApiResponse({ status: HttpStatus.OK, type: AdminUserDto })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Own account, or SUPPORT acting on a staff account',
  })
  @ApiResponse({ status: HttpStatus.CONFLICT, description: 'Last super admin' })
  async disable(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AdminUserDto> {
    try {
      return unwrapOrThrow(
        await this.userService.setAccountEnabled(AdminUserController.require(user), id, false),
      );
    } catch (error) {
      this.logger.error(
        { err: error, targetId: id },
        'Exception occurred in AdminUserController.disable',
      );
      throw error;
    }
  }

  @Patch(':id/enable')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.SUPER_ADMIN, UserRole.SUPPORT)
  @ApiOperation({ summary: 'Re-enable a disabled account; its old sessions stay ended' })
  @ApiResponse({ status: HttpStatus.OK, type: AdminUserDto })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Own account, or SUPPORT acting on a staff account',
  })
  async enable(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AdminUserDto> {
    try {
      return unwrapOrThrow(
        await this.userService.setAccountEnabled(AdminUserController.require(user), id, true),
      );
    } catch (error) {
      this.logger.error(
        { err: error, targetId: id },
        'Exception occurred in AdminUserController.enable',
      );
      throw error;
    }
  }

  /**
   * SUPER_ADMIN only. This is the privilege-escalation route: anyone who can call it can
   * grant themselves anything, so SUPPORT is deliberately excluded even though it holds the
   * other routes on this controller.
   */
  @Patch(':id/role')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: "Change someone's role and end their sessions" })
  @ApiResponse({ status: HttpStatus.OK, type: AdminUserDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Own account, or not a super admin' })
  @ApiResponse({ status: HttpStatus.CONFLICT, description: 'Last super admin' })
  @ApiResponse({ status: HttpStatus.SERVICE_UNAVAILABLE, description: 'Database fault' })
  async changeRole(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeRoleDto,
  ): Promise<AdminUserDto> {
    try {
      return unwrapOrThrow(
        await this.userService.changeRole(AdminUserController.require(user), id, dto),
      );
    } catch (error) {
      this.logger.error(
        { err: error, targetId: id },
        'Exception occurred in AdminUserController.changeRole',
      );
      throw error;
    }
  }

  /** SUPER_ADMIN only. For a lost device, without disabling the account. */
  @Post(':id/sign-out')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'End every session of a staff member' })
  @ApiResponse({ status: HttpStatus.OK, type: AdminUserDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Own account, or not a super admin' })
  @ApiResponse({ status: HttpStatus.CONFLICT, description: 'A customer account' })
  async signOut(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AdminUserDto> {
    try {
      return unwrapOrThrow(
        await this.userService.signOutStaff(AdminUserController.require(user), id),
      );
    } catch (error) {
      this.logger.error(
        { err: error, targetId: id },
        'Exception occurred in AdminUserController.signOut',
      );
      throw error;
    }
  }

  /** SUPER_ADMIN only: it leaves the account on its password alone until the next sign-in. */
  @Post(':id/two-step/reset')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: "Clear a staff member's two-step sign-in and end their sessions" })
  @ApiResponse({ status: HttpStatus.OK, type: AdminUserDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Own account, or not a super admin' })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'A customer account, or two-step sign-in was never set up',
  })
  async resetTwoStep(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AdminUserDto> {
    try {
      return unwrapOrThrow(
        await this.userService.resetTwoStep(AdminUserController.require(user), id),
      );
    } catch (error) {
      this.logger.error(
        { err: error, targetId: id },
        'Exception occurred in AdminUserController.resetTwoStep',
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
