import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { UserRole } from '../../../infra/prisma/prisma-client';
import { PeriodDto } from '../business/business.dto';
import {
  ActivityKind,
  ActivityKinds,
  ActivitySource,
  ActivitySources,
  TeamConstants,
} from './team.constants';

/** What one person did since Dhaka midnight, signing in left out. */
export class DoneTodayDto {
  @ApiProperty({ description: 'Orders moved to their next status.' }) orders!: number;
  @ApiProperty() payments!: number;
  @ApiProperty() catalog!: number;
  @ApiProperty() promotions!: number;
  @ApiProperty() reviews!: number;
  @ApiProperty() stock!: number;
  @ApiProperty({ description: 'Staff, customer accounts and delivery.' }) other!: number;
}

export class TeamMemberDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ description: 'Their name, or their email when they gave none.' }) name!: string;
  @ApiProperty({ enum: UserRole }) role!: UserRole;
  @ApiProperty() mfaEnabled!: boolean;
  @ApiProperty({ description: 'A live session was used within the last ten minutes.' })
  activeNow!: boolean;
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Null when they have never signed in.',
  })
  lastActiveAt!: string | null;
  @ApiProperty({ type: DoneTodayDto }) today!: DoneTodayDto;
}

export class StaffSpeedDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() confirmed!: number;
  @ApiProperty() dispatched!: number;
}

export class OrderSpeedDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Median, placed to confirmed, of orders staff confirmed. Null when there are none.',
  })
  confirmMinutes!: number | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Median, confirmed to dispatched. Null when there are none.',
  })
  dispatchMinutes!: number | null;
  @ApiProperty({ type: [StaffSpeedDto], description: 'Whoever moved the most first.' })
  perStaff!: StaffSpeedDto[];
}

/** Staff accounts only, over the last seven days whatever the range; invitations are now. */
export class SecurityDto {
  @ApiProperty() failedSignIns!: number;
  @ApiProperty() failedMfa!: number;
  @ApiProperty() newDevices!: number;
  @ApiProperty({ description: 'Times the MFA requirement for staff was turned off.' })
  mfaTurnedOff!: number;
  @ApiProperty({ description: 'Other changes to the sign-in settings.' }) settingsChanged!: number;
  @ApiProperty() openInvitations!: number;
}

export class StaffReportDto {
  @ApiProperty({ type: PeriodDto, description: 'What `speed` covers.' }) period!: PeriodDto;
  @ApiProperty({ type: [TeamMemberDto], description: 'Whoever was active last first.' })
  team!: TeamMemberDto[];
  @ApiProperty({ type: OrderSpeedDto }) speed!: OrderSpeedDto;
  @ApiProperty({ type: SecurityDto }) security!: SecurityDto;
}

export class ActivityQueryDto {
  @ApiPropertyOptional({ description: '`nextCursor` of the page before.' })
  @IsOptional()
  @IsString()
  @MaxLength(TeamConstants.MaxCursorLength)
  cursor?: string;

  @ApiPropertyOptional({ default: TeamConstants.FeedLimit, maximum: TeamConstants.MaxFeedLimit })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(TeamConstants.MaxFeedLimit)
  limit: number = TeamConstants.FeedLimit;

  @ApiPropertyOptional({ format: 'uuid', description: 'One staff member only.' })
  @IsOptional()
  @IsUUID()
  actorId?: string;

  @ApiPropertyOptional({ enum: ActivityKinds })
  @IsOptional()
  @IsIn(ActivityKinds)
  kind?: ActivityKind;
}

export class ActivityDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: ActivitySources }) source!: ActivitySource;
  @ApiProperty({ format: 'date-time' }) at!: string;
  @ApiProperty({ format: 'uuid' }) actorId!: string;
  @ApiProperty({ type: String, nullable: true, description: 'Null when the account is gone.' })
  actorName!: string | null;
  @ApiProperty({
    example: 'order.confirmed',
    description: 'An audit action, or `order.<status>`, or `stock.<reason>`, in lower case.',
  })
  action!: string;
  @ApiProperty({ example: 'Order' }) targetType!: string;
  @ApiProperty({ type: String, nullable: true }) targetId!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Null when there is no name for it.' })
  targetLabel!: string | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Units, signed, for a stock change.' })
  quantity!: number | null;
}

export class ActivityPageDto {
  @ApiProperty({ type: [ActivityDto], description: 'Newest first.' }) items!: ActivityDto[];
  @ApiProperty({ type: String, nullable: true, description: 'Null on the last page.' })
  nextCursor!: string | null;
}
