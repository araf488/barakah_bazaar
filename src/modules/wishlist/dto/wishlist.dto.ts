import { ApiProperty } from '@nestjs/swagger';
import { ProductListItemDto } from '../../catalog/dto/catalog-response.dto';

export class WishlistDto {
  @ApiProperty({ type: [ProductListItemDto], description: 'Newest saved first' })
  items!: ProductListItemDto[];
}

export class WishlistStateDto {
  @ApiProperty({ description: 'Whether this customer has the product saved' })
  saved!: boolean;
}
