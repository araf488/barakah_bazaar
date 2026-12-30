export const StorageConstants = {
  /** Seconds a signed upload address stays valid. */
  SignedUploadTtlSeconds: 300,
  /** The Supabase bucket product pictures go to. R2's comes from `R2_BUCKET`. */
  SupabaseProductImagesBucket: 'product-images',
  /** Host of R2's S3 API, below the account id. Uploads go here, never to the public address. */
  R2ApiDomain: 'r2.cloudflarestorage.com',
  /** R2 has no regions; its S3 API wants this word where S3 has one. */
  R2Region: 'auto',
} as const;
