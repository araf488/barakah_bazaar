/** The shape and size a picture is saved in, set by where the shop shows it. */
export interface PictureFrame {
  /** Width over height. */
  aspect: number;
  /** The longer side, in pixels, that a picture is made smaller to. Never made larger. */
  maxEdge: number;
  /** Below this many pixels across, staff are told that the picture may look blurred. */
  minWidth: number;
}

/** One entry for each kind of picture that staff upload. */
export const PICTURE_FRAMES = {
  /** Square everywhere in the shop, and at most about 700 px wide, doubled for sharp screens. */
  product: { aspect: 1, maxEdge: 1600, minWidth: 600 },
  /** The home page's square tile: at most about 280 px wide, doubled for sharp screens. */
  category: { aspect: 1, maxEdge: 600, minWidth: 300 },
} as const satisfies Record<string, PictureFrame>;

/** Picture files a browser can open and storage accepts (`ImageUploadUrlDto`). */
export const PICTURE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export const isPictureType = (type: string): boolean =>
  (PICTURE_TYPES as readonly string[]).includes(type);
