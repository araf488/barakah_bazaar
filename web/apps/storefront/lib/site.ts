// What this deployment is, read per request: one image serves every environment, so the API hands
// these over at startup (src/web/web-mount.ts) and none may be fixed at build time.

/** `next dev`, which runs without the API's hand-over. */
const LOCAL_BASE_URL = 'http://localhost:3000';

const INDEXABLE = 'true';

/** The address customers know the shop by, without a trailing slash or path. */
export const publicBaseUrl = (): string =>
  new URL(process.env.WEB_PUBLIC_BASE_URL || LOCAL_BASE_URL).origin;

/** Where staff upload product images, or `undefined` while image storage is not set up. */
export const storageOrigin = (): string | undefined =>
  process.env.WEB_STORAGE_BASE_URL ? new URL(process.env.WEB_STORAGE_BASE_URL).origin : undefined;

/** Production alone, once launched. A test shop in search results would take real orders. */
export const isIndexable = (): boolean => process.env.WEB_INDEXABLE === INDEXABLE;

/** An address on this site, or one already absolute (an uploaded image), as a full URL. */
export const absoluteUrl = (pathOrUrl: string): string => new URL(pathOrUrl, publicBaseUrl()).href;
