import type { PictureFrame } from './frames';
import { angleOf, type PictureEdit, type PictureSize, scaleOf } from './geometry';
import { applyTone, isToneChanged } from './tone';

/** A picture file opened in the browser, not sent anywhere yet. */
export interface OpenedPicture extends PictureSize {
  /** As it came, for the saved file. */
  full: CanvasImageSource;
  /** Smaller, so that a large photo still moves smoothly on a phone. */
  preview: CanvasImageSource;
}

/** A chosen picture and what has been done to it so far. `savePicture` turns it into a file. */
export interface ChosenPicture {
  picture: OpenedPicture;
  edit: PictureEdit;
}

const PREVIEW_EDGE = 1280;
const BACKGROUND = '#ffffff';
const WEBP = { type: 'image/webp', quality: 0.82 } as const;
const JPEG = { type: 'image/jpeg', quality: 0.85 } as const;

const canvasOf = (width: number, height: number): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

const contextOf = (canvas: HTMLCanvasElement): CanvasRenderingContext2D => {
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('This browser gave no canvas to draw on');
  }
  return context;
};

const previewOf = (image: HTMLImageElement): CanvasImageSource => {
  const { naturalWidth: width, naturalHeight: height } = image;
  const ratio = PREVIEW_EDGE / Math.max(width, height);
  if (ratio >= 1) {
    return image;
  }
  const canvas = canvasOf(
    Math.max(1, Math.round(width * ratio)),
    Math.max(1, Math.round(height * ratio)),
  );
  const context = contextOf(canvas);
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
};

/**
 * Opens a picture file. Rejects one that is damaged or is not a picture.
 *
 * Through an image element rather than `createImageBitmap`, whose option for turning a phone's
 * photo the right way up is an error in older browsers. An image element always does it.
 */
export const openPicture = async (file: Blob): Promise<OpenedPicture> => {
  const address = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = address;
    await image.decode();
    return {
      full: image,
      preview: previewOf(image),
      width: image.naturalWidth,
      height: image.naturalHeight,
    };
  } finally {
    URL.revokeObjectURL(address);
  }
};

/** Draws the framed part of a picture over the whole canvas, on white. */
export const drawPicture = (
  context: CanvasRenderingContext2D,
  source: CanvasImageSource,
  size: PictureSize,
  edit: PictureEdit,
  aspect: number,
): void => {
  const { width, height } = context.canvas;
  const scale = scaleOf(edit, size, aspect) * width;

  context.save();
  context.clearRect(0, 0, width, height);
  context.imageSmoothingQuality = 'high';
  context.translate(width / 2 + edit.x * width, height / 2 + edit.y * width);
  context.rotate(angleOf(edit));
  context.scale(edit.flipped ? -scale : scale, scale);
  context.drawImage(source, -size.width / 2, -size.height / 2, size.width, size.height);
  context.restore();

  if (isToneChanged(edit)) {
    const pixels = context.getImageData(0, 0, width, height);
    applyTone(pixels.data, edit);
    context.putImageData(pixels, 0, 0);
  }

  // Last and behind, so that a darker picture does not come with grey edges.
  context.save();
  context.globalCompositeOperation = 'destination-over';
  context.fillStyle = BACKGROUND;
  context.fillRect(0, 0, width, height);
  context.restore();
};

/** The saved picture's width: the framed part's own pixels, up to what the shop has use for. */
export const savedWidthOf = (
  size: PictureSize,
  edit: PictureEdit,
  { aspect, maxEdge }: PictureFrame,
): number => {
  const own = Math.round(1 / scaleOf(edit, size, aspect));
  return Math.max(1, Math.min(own, Math.round(maxEdge * Math.min(1, aspect))));
};

const encode = (
  canvas: HTMLCanvasElement,
  { type, quality }: { type: string; quality: number },
): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be encoded'))),
      type,
      quality,
    );
  });

/**
 * The edited picture as a new file. Drawn afresh, so nothing the camera wrote into the original
 * goes along, such as where the photo was taken.
 */
export const savePicture = async (
  picture: OpenedPicture,
  edit: PictureEdit,
  frame: PictureFrame,
): Promise<Blob> => {
  const width = savedWidthOf(picture, edit, frame);
  const canvas = canvasOf(width, Math.max(1, Math.round(width / frame.aspect)));
  drawPicture(contextOf(canvas), picture.full, picture, edit, frame.aspect);

  const webp = await encode(canvas, WEBP);
  // Safari cannot write WebP and answers with a PNG, many times the size of a JPEG.
  return webp.type === WEBP.type ? webp : encode(canvas, JPEG);
};
