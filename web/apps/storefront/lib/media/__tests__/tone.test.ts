import { describe, expect, it } from 'vitest';

import { applyTone, isToneChanged } from '../tone';

const NONE = { brightness: 0, contrast: 0, colour: 0 };
const toned = (pixel: number[], tone: Partial<typeof NONE>): number[] => {
  const pixels = Uint8ClampedArray.from(pixel);
  applyTone(pixels, { ...NONE, ...tone });
  return [...pixels];
};

describe('applyTone', () => {
  it('leaves a picture alone at nought', () => {
    expect(toned([10, 128, 250, 77], {})).toEqual([10, 128, 250, 77]);
    expect(isToneChanged(NONE)).toBe(false);
    expect(isToneChanged({ ...NONE, colour: 1 })).toBe(true);
  });

  it('brightens and darkens, stopping at white, and never touches transparency', () => {
    expect(toned([100, 100, 200, 77], { brightness: 50 })).toEqual([150, 150, 255, 77]);
    expect(toned([100, 100, 200, 77], { brightness: -50 })).toEqual([50, 50, 100, 77]);
  });

  it('spreads contrast from middle grey', () => {
    expect(toned([128, 128, 128, 255], { contrast: 50 })).toEqual([128, 128, 128, 255]);
    expect(toned([100, 100, 100, 255], { contrast: 50 })).toEqual([86, 86, 86, 255]);
    expect(toned([100, 100, 100, 255], { contrast: -50 })).toEqual([114, 114, 114, 255]);
  });

  it('takes colour away at -50, and strengthens it above nought', () => {
    const [red, green, blue] = toned([200, 100, 50, 255], { colour: -50 });
    expect(red).toBe(118);
    expect(green).toBe(118);
    expect(blue).toBe(118);

    expect(toned([200, 100, 50, 255], { colour: 25 })).toEqual([241, 91, 16, 255]);
  });

  it('changes every pixel', () => {
    expect(toned([10, 10, 10, 255, 20, 20, 20, 255], { brightness: 50 })).toEqual([
      15, 15, 15, 255, 30, 30, 30, 255,
    ]);
  });
});
