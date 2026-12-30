import { describe, expect, it } from 'vitest';

import {
  angleOf,
  flip,
  minZoomOf,
  moveTo,
  type PictureEdit,
  type PictureSize,
  reachOf,
  reshape,
  scaleOf,
  turnBy,
  UNEDITED,
} from '../geometry';

const WIDE: PictureSize = { width: 2000, height: 1000 };
const TALL: PictureSize = { width: 900, height: 1600 };

/** The picture pixel, from the picture's middle, that shows at a place in the frame. */
const pixelAt = (edit: PictureEdit, size: PictureSize, aspect: number, x: number, y: number) => {
  const angle = -angleOf(edit);
  const [dx, dy] = [x - edit.x, y - edit.y];
  const scale = scaleOf(edit, size, aspect);
  const across = (dx * Math.cos(angle) - dy * Math.sin(angle)) / scale;
  return {
    x: edit.flipped ? -across : across,
    y: (dx * Math.sin(angle) + dy * Math.cos(angle)) / scale,
  };
};

const corners = (aspect: number): [number, number][] => [
  [-0.5, -0.5 / aspect],
  [0.5, -0.5 / aspect],
  [-0.5, 0.5 / aspect],
  [0.5, 0.5 / aspect],
];

describe('an unedited picture', () => {
  it('fills a square frame by its shorter side, with slack along the longer one', () => {
    expect(scaleOf(UNEDITED, WIDE, 1)).toBeCloseTo(1 / 1000);
    expect(reachOf(UNEDITED, WIDE, 1)).toEqual({ x: 0.5, y: 0 });
    expect(minZoomOf(UNEDITED, WIDE, 1)).toBeCloseTo(0.5);
  });

  it('cannot be moved or zoomed out when it has the frame’s own shape', () => {
    const size = { width: 800, height: 600 };
    const reach = reachOf(UNEDITED, size, 4 / 3);

    expect(reach.x).toBeCloseTo(0);
    expect(reach.y).toBeCloseTo(0);
    expect(minZoomOf(UNEDITED, size, 4 / 3)).toBeCloseTo(1);
  });
});

describe('moveTo', () => {
  it('stops at the picture’s edge', () => {
    expect(moveTo(UNEDITED, { x: 9, y: 9 }, WIDE, 1)).toMatchObject({ x: 0.5, y: 0 });
    expect(moveTo(UNEDITED, { x: -0.2, y: 0 }, WIDE, 1)).toMatchObject({ x: -0.2, y: 0 });
  });
});

describe('reshape', () => {
  it('holds the zoom between the whole picture and four times', () => {
    expect(reshape(UNEDITED, { zoom: 0.01 }, WIDE, 1).zoom).toBeCloseTo(0.5);
    expect(reshape(UNEDITED, { zoom: 40 }, WIDE, 1).zoom).toBe(4);
  });

  it('centres a picture that is zoomed out to be whole', () => {
    const moved = moveTo(UNEDITED, { x: 0.4, y: 0 }, WIDE, 1);

    const whole = reshape(moved, { zoom: 0 }, WIDE, 1);

    expect(whole.x).toBeCloseTo(0);
    expect(whole.y).toBeCloseTo(0);
  });

  it.each([{ zoom: 3 }, { straighten: 7 }, { turn: 90 as const }])(
    'keeps what is in the middle of the frame there, for %j',
    (change) => {
      const start = moveTo(reshape(UNEDITED, { zoom: 2 }, WIDE, 1), { x: 0.3, y: -0.1 }, WIDE, 1);
      const before = pixelAt(start, WIDE, 1, 0, 0);

      const after = pixelAt(reshape(start, change, WIDE, 1), WIDE, 1, 0, 0);

      expect(after.x).toBeCloseTo(before.x, 6);
      expect(after.y).toBeCloseTo(before.y, 6);
    },
  );

  const cases = [WIDE, TALL].flatMap((size) =>
    [1, 4 / 3, 0.5].flatMap((aspect) =>
      ([0, 90, 180, 270] as const).flatMap((turn) =>
        [-15, 0, 4, 15].flatMap((straighten) =>
          [1, 2.5].map((zoom) => ({ size, aspect, change: { zoom, turn, straighten } })),
        ),
      ),
    ),
  );

  it.each(cases)('leaves no corner of the frame bare: %j', ({ size, aspect, change }) => {
    const edit = moveTo(reshape(UNEDITED, change, size, aspect), { x: 5, y: -5 }, size, aspect);

    const shown = corners(aspect).map(([x, y]) => pixelAt(edit, size, aspect, x, y));

    expect(Math.max(...shown.map(({ x }) => Math.abs(x)))).toBeLessThanOrEqual(
      size.width / 2 + 1e-6,
    );
    expect(Math.max(...shown.map(({ y }) => Math.abs(y)))).toBeLessThanOrEqual(
      size.height / 2 + 1e-6,
    );
  });
});

describe('turnBy', () => {
  it('turns both ways and comes back round after four', () => {
    expect(turnBy(UNEDITED, -90, WIDE, 1).turn).toBe(270);
    let edit = moveTo(UNEDITED, { x: 0.25, y: 0 }, WIDE, 1);
    edit = turnBy(edit, 90, WIDE, 1);
    expect(edit.turn).toBe(90);
    expect(edit.x).toBeCloseTo(0);
    expect(edit.y).toBeCloseTo(0.25);

    for (let quarter = 0; quarter < 3; quarter += 1) {
      edit = turnBy(edit, 90, WIDE, 1);
    }
    expect(edit.turn).toBe(0);
    expect(edit.x).toBeCloseTo(0.25);
    expect(edit.y).toBeCloseTo(0);
  });
});

describe('flip', () => {
  const edit = moveTo(
    reshape(UNEDITED, { zoom: 2, turn: 90, straighten: 6 }, WIDE, 1),
    { x: 0.2, y: 0.1 },
    WIDE,
    1,
  );

  it('shows on the left what was on the right', () => {
    const right = pixelAt(edit, WIDE, 1, 0.3, 0.2);
    const left = pixelAt(flip(edit), WIDE, 1, -0.3, 0.2);

    expect(left.x).toBeCloseTo(right.x, 6);
    expect(left.y).toBeCloseTo(right.y, 6);
  });

  it('is undone by a second flip, and leaves no minus zero', () => {
    expect(flip(flip(edit))).toEqual(edit);
    expect(flip(UNEDITED)).toEqual({ ...UNEDITED, flipped: true });
  });
});
