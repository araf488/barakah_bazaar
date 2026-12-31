export const WishlistConstants = {
  RouteBase: 'wishlist',
  ProductResourceName: 'Product',
  /** Products one customer may save. The page shows them all, so it stays a page. */
  MaxItems: 100,
} as const;

export const WishlistMessages = {
  /** {0} = the cap. */
  FullTemplate: 'You can save at most {0} products. Remove one before saving another.',
} as const;
