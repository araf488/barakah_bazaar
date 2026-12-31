import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
  OmitType,
  PickType,
} from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { TrimString } from '../../../common/dto/trim.decorator';
import { BANGLADESH_MOBILE_PATTERN } from '../../../common/phone/bangladesh-phone';
import {
  Language,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '../../../infra/prisma/prisma-client';
import { CartConstants } from '../../cart/cart.constants';
import { CreateAddressDto } from '../../user/dto/create-address.dto';
import { OrderConstants } from '../order.constants';
import { OrderItemDto, PlaceOrderDto } from './order.dto';

export class GuestLineDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  variantId!: string;

  @ApiProperty({ minimum: 1, maximum: CartConstants.MaxQuantityPerLine })
  @IsInt()
  @Min(1)
  @Max(CartConstants.MaxQuantityPerLine)
  quantity!: number;
}

/** What a guest is buying. Their basket lives in their own browser, so it travels with the request. */
export class GuestBasketDto {
  @ApiProperty({ type: [GuestLineDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(CartConstants.MaxLines)
  @ArrayUnique(({ variantId }: GuestLineDto) => variantId)
  @ValidateNested({ each: true })
  @Type(() => GuestLineDto)
  lines!: GuestLineDto[];
}

/** A basket and the place it would go to: enough to price delivery and offer delivery windows. */
export class GuestDeliveryDto extends IntersectionType(
  GuestBasketDto,
  PickType(CreateAddressDto, ['division', 'district', 'unit'] as const),
) {}

/** An order from somebody without an account. There is no promo code here: codes need one. */
export class PlaceGuestOrderDto extends IntersectionType(
  GuestBasketDto,
  OmitType(CreateAddressDto, ['label'] as const),
  OmitType(PlaceOrderDto, ['addressId', 'promotionCode', 'acceptPriceChanges'] as const),
) {
  @ApiPropertyOptional({ description: 'Where to send news of the order. Never confirmed.' })
  @IsOptional()
  @TrimString()
  @IsEmail()
  @MaxLength(OrderConstants.MaxGuestEmailLength)
  email?: string;

  @ApiProperty({ enum: Language, description: 'The language messages about the order are in.' })
  @IsEnum(Language)
  language!: Language;

  @ApiProperty({
    description:
      'What the page said the order comes to, delivery included, in poysha. An order that comes ' +
      'to anything else is refused, so nobody pays a price they did not see.',
  })
  @IsInt()
  @Min(0)
  seenTotalPoysha!: number;

  @ApiProperty({
    format: 'uuid',
    description: 'Made by the page. Sending the same order twice places it once.',
  })
  @IsUUID()
  requestKey!: string;
}

/** How a guest proves an order is theirs. Both have to match. */
export class FindGuestOrderDto {
  @ApiProperty({ example: 'BB-20260830-000042' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(OrderConstants.MaxSearchLength)
  orderNumber!: string;

  @ApiProperty({ example: '01712345678', description: 'The phone number given with the order.' })
  @TrimString()
  @IsString()
  @Matches(BANGLADESH_MOBILE_PATTERN, { message: 'phone must be a Bangladeshi mobile number' })
  phone!: string;
}

export class GuestOrderStepDto {
  @ApiProperty({ enum: OrderStatus }) toStatus!: OrderStatus;
  @ApiProperty() createdAt!: Date;
}

/**
 * What a guest sees of their order. It leaves out the name and the street, because an order number
 * and a phone number are easier to come by than a password.
 */
export class GuestOrderDto {
  @ApiProperty({ example: 'BB-20260830-000042' }) orderNumber!: string;
  @ApiProperty({ enum: OrderStatus }) status!: OrderStatus;
  @ApiProperty({ enum: PaymentMethod }) paymentMethod!: PaymentMethod;
  @ApiProperty({ enum: PaymentStatus }) paymentStatus!: PaymentStatus;
  @ApiProperty({ description: 'True while the order waits for staff to approve its payment.' })
  paymentHeld!: boolean;
  @ApiProperty() district!: string;
  @ApiProperty() unit!: string;
  @ApiProperty() subtotalPoysha!: number;
  @ApiProperty() deliveryFeePoysha!: number;
  @ApiProperty() discountPoysha!: number;
  @ApiProperty() totalPoysha!: number;
  @ApiProperty() placedAt!: Date;
  @ApiPropertyOptional({ nullable: true }) deliveredAt!: Date | null;
  @ApiProperty({ type: [OrderItemDto] }) items!: OrderItemDto[];
  @ApiProperty({ type: [GuestOrderStepDto], description: 'Its history, without staff notes.' })
  events!: GuestOrderStepDto[];
  @ApiPropertyOptional({
    description:
      'Online money on its way back, in poysha; 0 when there is none, and absent when it could ' +
      'not be read.',
  })
  refundOnItsWayPoysha?: number;
}
