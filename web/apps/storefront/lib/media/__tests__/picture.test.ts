import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UNEDITED } from '../geometry';
import {
  drawPicture,
  type OpenedPicture,
  openPicture,
  savedWidthOf,
  savePicture,
} from '../picture';

const SQUARE = { aspect: 1, maxEdge: 1600, minWidth: 600 };
const SOURCE = {} as CanvasImageSource;

/** A stand-in for a canvas's context that writes down what is done to it, in order. */
const contextFor = (canvas: { width: number; height: number }) => {
  const done: string[] = [];
  const log =
    (name: string) =>
    (...given: unknown[]) => {
      done.push([name, ...given.filter((one) => typeof one === 'number')].join(' '));
    };
  const context = {
    canvas,
    done,
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    save: log('save'),
    restore: log('restore'),
    clearRect: log('clearRect'),
    translate: log('translate'),
    rotate: log('rotate'),
    scale: log('scale'),
    drawImage: log('drawImage'),
    putImageData: log('putImageData'),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    fillRect() {
      done.push(`fill ${context.fillStyle} ${context.globalCompositeOperation}`);
    },
  };
  return context;
};
const asContext = (context: ReturnType<typeof contextFor>) =>
  context as unknown as CanvasRenderingContext2D;

let made: ReturnType<typeof contextFor>[];

beforeEach(() => {
  made = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    const context = contextFor(this);
    made.push(context);
    return asContext(context) as never;
  });
});
afterEach(() => vi.restoreAllMocks());

describe('drawPicture', () => {
  it('draws the framed part, then puts white behind it', () => {
    const context = contextFor({ width: 500, height: 500 });

    drawPicture(asContext(context), SOURCE, { width: 2000, height: 1000 }, UNEDITED, 1);

    expect(context.done).toEqual([
      'save',
      'clearRect 0 0 500 500',
      'translate 250 250',
      'rotate 0',
      'scale 0.5 0.5',
      'drawImage -1000 -500 2000 1000',
      'restore',
      'save',
      'fill #ffffff destination-over',
      'restore',
    ]);
  });

  it('mirrors a flipped picture, and changes the tone before the white goes in', () => {
    const context = contextFor({ width: 100, height: 100 });
    const edit = { ...UNEDITED, flipped: true, brightness: -20 };

    drawPicture(asContext(context), SOURCE, { width: 100, height: 100 }, edit, 1);

    expect(context.done).toContain('scale -1 1');
    expect(context.done.indexOf('putImageData 0 0')).toBeGreaterThan(-1);
    expect(context.done.indexOf('putImageData 0 0')).toBeLessThan(
      context.done.indexOf('fill #ffffff destination-over'),
    );
  });
});

describe('savedWidthOf', () => {
  it.each([
    ['a large photo is made smaller', { width: 4000, height: 3000 }, 1, 1600],
    ['a small one is never made larger', { width: 900, height: 700 }, 1, 700],
    ['zooming in leaves fewer pixels', { width: 4000, height: 3000 }, 4, 750],
  ])('%s', (_, size, zoom, expected) => {
    expect(savedWidthOf(size, { ...UNEDITED, zoom }, SQUARE)).toBe(expected);
  });

  it('holds the longer side of a tall frame to the limit', () => {
    const size = { width: 4000, height: 8000 };

    expect(savedWidthOf(size, UNEDITED, { ...SQUARE, aspect: 0.5 })).toBe(800);
  });
});

describe('savePicture', () => {
  const picture: OpenedPicture = { full: SOURCE, preview: SOURCE, width: 4000, height: 3000 };
  const answerWith = (types: (string | null)[]) => {
    const asked: [string | undefined, number | undefined][] = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done, type, quality) => {
      const given = types[asked.length] ?? null;
      asked.push([type, quality as number]);
      done(given ? new Blob(['x'], { type: given }) : null);
    });
    return asked;
  };

  it('makes a WebP of the frame’s shape', async () => {
    const asked = answerWith(['image/webp']);

    const file = await savePicture(picture, UNEDITED, { ...SQUARE, aspect: 2 });

    expect(file.type).toBe('image/webp');
    expect(asked).toEqual([['image/webp', 0.82]]);
    expect(made[0]!.canvas).toMatchObject({ width: 1600, height: 800 });
  });

  it('makes a JPEG where the browser cannot write WebP', async () => {
    const asked = answerWith(['image/png', 'image/jpeg']);

    await expect(savePicture(picture, UNEDITED, SQUARE)).resolves.toMatchObject({
      type: 'image/jpeg',
    });
    expect(asked[1]).toEqual(['image/jpeg', 0.85]);
  });

  it('rejects when nothing could be made', async () => {
    answerWith([null]);

    await expect(savePicture(picture, UNEDITED, SQUARE)).rejects.toThrow(
      'The picture could not be encoded',
    );
  });

  it('rejects without a canvas', async () => {
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);

    await expect(savePicture(picture, UNEDITED, SQUARE)).rejects.toThrow(
      'This browser gave no canvas to draw on',
    );
  });
});

describe('openPicture', () => {
  const revoke = vi.fn();
  const imageOf = (width: number, height: number, decode: () => Promise<void>) =>
    vi.stubGlobal(
      'Image',
      class {
        src = '';
        naturalWidth = width;
        naturalHeight = height;
        decode = decode;
      },
    );

  beforeEach(() => {
    revoke.mockReset();
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:1', revokeObjectURL: revoke });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('gives the size, and a smaller copy of a large photo to work with', async () => {
    imageOf(4000, 2000, () => Promise.resolve());

    const picture = await openPicture(new Blob());

    expect(picture).toMatchObject({ width: 4000, height: 2000 });
    expect(picture.preview).toMatchObject({ width: 1280, height: 640 });
    expect(picture.full).toMatchObject({ src: 'blob:1' });
    expect(revoke).toHaveBeenCalledWith('blob:1');
  });

  it('works on a small picture itself', async () => {
    imageOf(800, 600, () => Promise.resolve());

    const picture = await openPicture(new Blob());

    expect(picture.preview).toBe(picture.full);
  });

  it('rejects a damaged file and lets go of it', async () => {
    imageOf(0, 0, () => Promise.reject(new Error('damaged')));

    await expect(openPicture(new Blob())).rejects.toThrow('damaged');
    expect(revoke).toHaveBeenCalledWith('blob:1');
  });
});
