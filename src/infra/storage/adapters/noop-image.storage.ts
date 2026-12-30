import { ImageStorage } from '../image-storage.port';

/** Bound while no storage is set up: uploads are refused, and everything else works. */
export class NoopImageStorage extends ImageStorage {
  readonly isConfigured = false;

  createSignedUploadUrl(): Promise<null> {
    return Promise.resolve(null);
  }

  getPublicUrl(): null {
    return null;
  }

  deleteFile(): Promise<boolean> {
    return Promise.resolve(false);
  }
}
