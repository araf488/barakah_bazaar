/** What the browser needs to send one file straight to storage. */
export interface SignedUpload {
  signedUrl: string;
  expiresInSeconds: number;
}

/**
 * Where product pictures are kept. An abstract class rather than an interface, so that it is its
 * own injection token.
 *
 * Files never stream through this API: it signs a short-lived address for one file, the browser
 * sends the file there, and the API records its public address.
 */
export abstract class ImageStorage {
  /** False when no provider is set up, which health reports as `disabled`. */
  abstract readonly isConfigured: boolean;

  /**
   * An address that accepts one file of this content type at this path, for a few minutes.
   * Null when storage is unavailable.
   */
  abstract createSignedUploadUrl(
    objectPath: string,
    contentType: string,
  ): Promise<SignedUpload | null>;

  /**
   * The public address a stored file is served from, or null when storage is unavailable.
   *
   * Built here rather than accepted from a client: letting the caller supply the URL would let it
   * point anywhere, turning a product image into an arbitrary-content embed on the storefront.
   */
  abstract getPublicUrl(objectPath: string): string | null;

  /**
   * Deletes a stored file. True once it is gone, which includes a file that was never there, so
   * a removal that failed halfway can be tried again. False when storage could not do it.
   */
  abstract deleteFile(objectPath: string): Promise<boolean>;
}
