import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { TrimString } from '../../../common/dto/trim.decorator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { Language, OrderStatus, UserRole } from '../../../infra/prisma/prisma-client';
import { AuthConstants } from '../../auth/auth.constants';
import { AccountGroup, AccountGroups, AdminConstants } from '../admin.constants';

/** A user as staff see them — more than the customer's own profile exposes. */
export class AdminUserDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() email!: string;
  @ApiPropertyOptional({ nullable: true }) phone!: string | null;
  @ApiPropertyOptional({ nullable: true }) fullName!: string | null;
  @ApiProperty({ enum: UserRole }) role!: UserRole;
  @ApiProperty() isActive!: boolean;
  @ApiPropertyOptional({
    nullable: true,
    description: 'Filled in for one account only; in a list and in the audit log it is null.',
  })
  lastSeenAt!: Date | null;
  @ApiProperty() createdAt!: Date;
}

/** One account, with what staff need to know about how its owner can sign in. */
export class AdminUserDetailDto extends AdminUserDto {
  @ApiProperty({ description: 'Whether the owner has proved the email address is theirs' })
  emailVerified!: boolean;

  @ApiProperty({ description: 'Whether two-step sign-in is set up' })
  twoStepOn!: boolean;
}

/** One of a customer's orders, as SUPPORT may see it: no address, no items, no payment. */
export class CustomerOrderDto {
  @ApiProperty({ example: 'BB-20260830-000042' }) orderNumber!: string;
  @ApiProperty({ enum: OrderStatus }) status!: OrderStatus;
  @ApiProperty({ description: 'Integer poysha' }) totalPoysha!: number;
  @ApiProperty() placedAt!: Date;
}

export class AdminUserQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Matches email, phone or name' })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(AdminConstants.MaxUserSearchLength)
  search?: string;

  @ApiPropertyOptional({ enum: UserRole })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiPropertyOptional({
    enum: AccountGroups,
    description: 'Customers, or everyone who is staff. SUPPORT sees customers only.',
  })
  @IsOptional()
  @IsIn(Object.values(AccountGroups))
  group?: AccountGroup;

  @ApiPropertyOptional({ description: 'Restrict to enabled or disabled accounts' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  isActive?: boolean;
}

/** Changing a staff role. One write: the `role` column is where a role lives. */
export class ChangeRoleDto {
  @ApiProperty({ enum: UserRole })
  @IsEnum(UserRole)
  role!: UserRole;
}

/** Support opening a customer account on someone's behalf. No password: the customer sets it. */
export class CreateCustomerDto {
  @ApiProperty({ example: 'aisha@example.com' })
  @TrimString()
  @IsEmail()
  @MaxLength(AdminConstants.EmailMaxLength)
  email!: string;

  @ApiProperty({ example: 'Aisha Rahman' })
  @TrimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(AuthConstants.FullNameMaxLength)
  fullName!: string;

  @ApiPropertyOptional({ enum: Language, description: 'Defaults to BN' })
  @IsOptional()
  @IsEnum(Language)
  preferredLanguage?: Language;
}

/** The created account, and whether a set-your-password email is on its way. */
export class CustomerCreatedDto {
  @ApiProperty({ type: AdminUserDto }) user!: AdminUserDto;
  @ApiProperty({
    description:
      'False while email is off: the customer has been sent nothing to set a password with.',
  })
  passwordSetupEmailQueued!: boolean;
}
