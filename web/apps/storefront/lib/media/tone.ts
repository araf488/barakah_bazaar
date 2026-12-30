import type { PictureEdit } from './geometry';

type Tone = Pick<PictureEdit, 'brightness' | 'contrast' | 'colour'>;

const CHANNELS = 4;
const MIDDLE_GREY = 128;
const LEVELS = 256;
/** The parts of red, green and blue in how light a colour looks (ITU-R BT.709). */
const LUMA = { red: 0.2126, green: 0.7152, blue: 0.0722 } as const;

export const isToneChanged = ({ brightness, contrast, colour }: Tone): boolean =>
  brightness !== 0 || contrast !== 0 || colour !== 0;

/** What each of the 256 levels becomes: brightness multiplies, contrast spreads from mid grey. */
const levelsFor = ({ brightness, contrast }: Tone): Float32Array =>
  Float32Array.from(
    { length: LEVELS },
    (_, level) =>
      (level * (1 + brightness / 100) - MIDDLE_GREY) * (1 + contrast / 100) + MIDDLE_GREY,
  );

/**
 * Changes brightness, contrast and colour strength in place. Done by hand because a canvas's own
 * `filter` is missing from Safari, where staff would see one picture and upload another.
 */
export const applyTone = (pixels: Uint8ClampedArray, tone: Tone): void => {
  const levels = levelsFor(tone);
  // -50 takes the colour away and 50 doubles it.
  const strength = 1 + tone.colour / 50;

  for (let at = 0; at < pixels.length; at += CHANNELS) {
    const red = levels[pixels[at]!]!;
    const green = levels[pixels[at + 1]!]!;
    const blue = levels[pixels[at + 2]!]!;
    const grey = red * LUMA.red + green * LUMA.green + blue * LUMA.blue;
    // The array rounds, and holds each value between 0 and 255.
    pixels[at] = grey + (red - grey) * strength;
    pixels[at + 1] = grey + (green - grey) * strength;
    pixels[at + 2] = grey + (blue - grey) * strength;
  }
};
