import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsISO8601,
  IsOptional,
  IsRFC3339,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { UserRole } from '../../../infra/prisma/prisma-client';
import { AuditTrailActions, AuditTrailEntities } from '../admin.constants';

/** One recorded staff action. */
export class AuditLogEntryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) actorId!: string;
  @ApiProperty({ description: 'Their name now, or their email when they gave none.' })
  actorName!: string;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'As it was then.' })
  actorEmail!: string | null;
  @ApiProperty({ enum: UserRole, description: 'As it was then.' }) actorRole!: UserRole;
  @ApiProperty({ example: 'product.published' }) action!: string;
  @ApiProperty({ example: 'Product' }) entityType!: string;
  @ApiPropertyOptional({ nullable: true }) entityId!: string | null;
  @ApiProperty({
    example: 'Order',
    description:
      'What staff can open for it: a payment leads to its order, an image or a ' +
      'pack to its product. An account is a Customer while it shops, and a User while it is staff.',
  })
  targetType!: string;
  @ApiProperty({ type: String, nullable: true }) targetId!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Its name as it is now. Null when it has none, is gone, or could not be read.',
  })
  targetLabel!: string | null;
  @ApiPropertyOptional({ nullable: true, type: Object }) before!: unknown;
  @ApiPropertyOptional({ nullable: true, type: Object }) after!: unknown;
  @ApiPropertyOptional({ nullable: true }) requestId!: string | null;
  @ApiProperty() createdAt!: Date;
}

/**
 * Filters for the audit trail. Every field narrows; none widens.
 *
 * A bound passes two checks: RFC 3339 keeps out ISO 8601's week and ordinal dates, which `Date`
 * cannot read, and the strict ISO 8601 one keeps out days no month has.
 */
export class AuditLogQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: AuditTrailActions })
  @IsOptional()
  @IsIn(AuditTrailActions)
  action?: string;

  @ApiPropertyOptional({ enum: AuditTrailEntities })
  @IsOptional()
  @IsIn(AuditTrailEntities)
  entityType?: string;

  @ApiPropertyOptional({ description: 'All entries touching one record' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  entityId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'All entries by one staff member' })
  @IsOptional()
  @IsUUID()
  actorId?: string;

  @ApiPropertyOptional({ format: 'date-time', description: 'Inclusive lower bound' })
  @IsOptional()
  @IsRFC3339()
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({ format: 'date-time', description: 'Exclusive upper bound' })
  @IsOptional()
  @IsRFC3339()
  @IsISO8601({ strict: true })
  until?: string;
}
