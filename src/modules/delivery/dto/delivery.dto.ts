import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { TrimString } from '../../../common/dto/trim.decorator';
import { DeliveryConstants } from '../delivery.constants';

export class ZoneRuleDto {
  @ApiProperty({ description: 'Division name, as it appears in the geography dataset.' })
  @TrimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  division!: string;

  @ApiPropertyOptional({ nullable: true, description: 'Null means the whole division.' })
  @IsOptional()
  @TrimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  district?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Upazila, city thana or circle. Null means the whole district.',
  })
  @IsOptional()
  @TrimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  unit?: string | null;
}

export class CreateZoneDto {
  @ApiProperty()
  @TrimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(DeliveryConstants.MaxZoneNameLength)
  nameEn!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @TrimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(DeliveryConstants.MaxZoneNameLength)
  nameBn?: string | null;

  @ApiProperty({ description: 'Flat fee in poysha. 0 means free delivery in this zone.' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(DeliveryConstants.MaxAmountPoysha)
  feePoysha!: number;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'Subtotal in poysha at or above which delivery is free here. Null means never; for always, ' +
      'set the fee to 0.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(DeliveryConstants.MaxAmountPoysha)
  freeAbovePoysha?: number | null;

  @ApiPropertyOptional({
    description:
      'Used when no rule matches. True moves the default here from the zone that has it; the ' +
      'default itself cannot be unmarked or switched off.',
  })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(DeliveryConstants.MaxSortOrder)
  sortOrder?: number;

  @ApiPropertyOptional({ type: [ZoneRuleDto], description: 'Replaces the whole rule set.' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(DeliveryConstants.MaxRulesPerZone)
  @ValidateNested({ each: true })
  @Type(() => ZoneRuleDto)
  rules?: ZoneRuleDto[];
}

/** A field left out stays as it is. `rules`, when sent, replaces the whole set. */
export class UpdateZoneDto extends PartialType(CreateZoneDto, {
  skipNullProperties: false,
}) {}

export class DeliveryZoneDto {
  @ApiProperty() id!: string;
  @ApiProperty() nameEn!: string;
  @ApiPropertyOptional({ nullable: true }) nameBn!: string | null;
  @ApiProperty() feePoysha!: number;
  @ApiPropertyOptional({ nullable: true }) freeAbovePoysha!: number | null;
  @ApiProperty() isDefault!: boolean;
  @ApiProperty() isActive!: boolean;
  @ApiProperty() sortOrder!: number;
  @ApiProperty({ type: [ZoneRuleDto] }) rules!: ZoneRuleDto[];
}

/** What delivery costs in one zone, for a shopper who has not given an address yet. */
export class DeliveryRateDto {
  @ApiProperty() nameEn!: string;
  @ApiPropertyOptional({ nullable: true }) nameBn!: string | null;
  @ApiProperty() feePoysha!: number;
  @ApiPropertyOptional({
    nullable: true,
    description: 'Subtotal in poysha from which delivery is free here. Null means never.',
  })
  freeAbovePoysha!: number | null;
}

/** What delivering one basket to one address costs, and why. */
export class DeliveryQuoteDto {
  @ApiProperty() feePoysha!: number;
  @ApiProperty({ description: 'The zone the address resolved to.' }) zoneNameEn!: string;
  @ApiPropertyOptional({ nullable: true }) zoneNameBn!: string | null;
  @ApiProperty({ description: 'True when the fee was waived by the free-delivery threshold.' })
  isFree!: boolean;
  @ApiPropertyOptional({
    nullable: true,
    description: 'How much more the basket needs for free delivery. Null when unavailable here.',
  })
  freeDeliveryShortfallPoysha!: number | null;
}
