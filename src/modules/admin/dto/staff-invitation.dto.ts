import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { StaffInvitationStatus, UserRole } from '../../../infra/prisma/prisma-client';
import { TrimString } from '../../../common/dto/trim.decorator';
import { AuthConstants } from '../../auth/auth.constants';
import { AdminConstants } from '../admin.constants';

export class InviteStaffDto {
  @ApiProperty({ description: 'Where the invitation is sent. Lowercased before storage.' })
  @TrimString()
  @IsEmail()
  @MaxLength(AdminConstants.EmailMaxLength)
  email!: string;

  @ApiProperty({ enum: UserRole, description: 'The role this invitation grants on acceptance.' })
  @IsEnum(UserRole)
  role!: UserRole;
}

export class AcceptInvitationDto {
  @ApiProperty({ description: 'The token from the invitation link.' })
  @TrimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(AdminConstants.InvitationTokenMaxLength)
  token!: string;

  @ApiProperty({
    minLength: AuthConstants.PasswordMinLength,
    maxLength: AuthConstants.PasswordMaxLength,
  })
  @IsString()
  @MinLength(AuthConstants.PasswordMinLength)
  @MaxLength(AuthConstants.PasswordMaxLength)
  password!: string;

  @ApiProperty({ example: 'Rafiq Ahmed' })
  @TrimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(AuthConstants.FullNameMaxLength)
  fullName!: string;
}

/** What accepting answers. Deliberately nothing that could act as a session. */
export class InvitationAcceptedDto {
  @ApiProperty({ example: true })
  accepted!: boolean;
}

export class InvitationQueryDto {
  @ApiPropertyOptional({ enum: StaffInvitationStatus })
  @IsOptional()
  @IsEnum(StaffInvitationStatus)
  status?: StaffInvitationStatus;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: AdminConstants.MaxInvitationPageSize })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pageSize?: number;
}

/**
 * One invitation.
 *
 * There is deliberately no token field. The raw token exists once, in the email; the stored
 * hash is never returned, so a compromised staff account cannot read back a pending grant and
 * accept it themselves.
 */
export class StaffInvitationDto {
  @ApiProperty() id!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ enum: UserRole }) role!: UserRole;
  @ApiProperty({ enum: StaffInvitationStatus }) status!: StaffInvitationStatus;
  @ApiProperty({
    description: 'True when the deadline has passed. Derived, never stored as a status.',
  })
  isExpired!: boolean;
  @ApiProperty({ format: 'date-time' }) expiresAt!: string;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description:
      'The staff member who sent it; null for the operator start-up bootstrap invitation.',
  })
  invitedBy!: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  acceptedAt!: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  revokedAt!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

/**
 * What the invite endpoint answers with.
 *
 * `token` is present ONLY while `EMAIL_PROVIDER=noop`, so the flow can be completed in
 * development without a mailbox. With a real provider it is null and the token never leaves
 * the email.
 */
export class InvitationCreatedDto {
  @ApiProperty({ type: StaffInvitationDto }) invitation!: StaffInvitationDto;
  @ApiProperty({ description: 'True when the email was accepted for delivery.' })
  emailSent!: boolean;
  @ApiPropertyOptional({
    nullable: true,
    description: 'Development only: the raw token, returned while no email provider is configured.',
  })
  token!: string | null;
}

export class InvitationListDto {
  @ApiProperty({ type: [StaffInvitationDto] }) items!: StaffInvitationDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}
