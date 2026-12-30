// Where an edited picture sits behind its frame. Pure numbers, so the preview on screen and the
// saved file are worked out by the same code at different sizes.
//
// Lengths are in frame widths: the frame is 1 wide and 1 / aspect high, its middle at 0, 0.

export type QuarterTurn = 0 | 90 | 180 | 270;

export interface PictureEdit {
  /** 1 just fills the frame. Less shows the whole picture, with white beside it. */
  zoom: number;
  turn: QuarterTurn;
  /** Degrees, for a horizon that is not level. */
  straighten: number;
  flipped: boolean;
  /** How far the picture's middle is from the frame's. */
  x: number;
  y: number;
  /** Each -50 to 50, where 0 leaves the picture as it is. */
  brightness: number;
  contrast: number;
  colour: number;
}

export interface PictureSize {
  width: number;
  height: number;
}

export const UNEDITED: PictureEdit = {
  zoom: 1,
  turn: 0,
  straighten: 0,
  flipped: false,
  x: 0,
  y: 0,
  brightness: 0,
  contrast: 0,
  colour: 0,
};

export const MAX_ZOOM = 4;
export const MAX_STRAIGHTEN = 15;
export const MAX_TONE = 50;

const FULL_TURN = 360;

const clamp = (value: number, limit: number): number => Math.min(limit, Math.max(-limit, value));

/** How far the picture is turned in all, in radians, clockwise. */
export const angleOf = (edit: PictureEdit): number =>
  ((edit.turn + edit.straighten) * Math.PI) / (FULL_TURN / 2);

const rotate = (x: number, y: number, angle: number): { x: number; y: number } => ({
  x: x * Math.cos(angle) - y * Math.sin(angle),
  y: x * Math.sin(angle) + y * Math.cos(angle),
});

/** The width and height of the level box around a `width` by `height` box turned by `angle`. */
const boxAround = (width: number, height: number, angle: number): PictureSize => {
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  return { width: width * cos + height * sin, height: width * sin + height * cos };
};

/** The scale at which the picture just fills the frame, leaving no corner bare. */
const coverScale = (edit: PictureEdit, size: PictureSize, aspect: number): number => {
  const needed = boxAround(1, 1 / aspect, angleOf(edit));
  return Math.max(needed.width / size.width, needed.height / size.height);
};

/** The zoom at which the whole picture is in view. */
export const minZoomOf = (edit: PictureEdit, size: PictureSize, aspect: number): number => {
  const box = boxAround(size.width, size.height, angleOf(edit));
  const fit = Math.min(1 / box.width, 1 / aspect / box.height);
  return fit / coverScale(edit, size, aspect);
};

/** Frame widths per picture pixel. */
export const scaleOf = (edit: PictureEdit, size: PictureSize, aspect: number): number =>
  coverScale(edit, size, aspect) * edit.zoom;

/** How far the picture can move along its own two sides before the frame runs off its edge. */
const slack = (edit: PictureEdit, size: PictureSize, aspect: number): { x: number; y: number } => {
  const scale = scaleOf(edit, size, aspect);
  const needed = boxAround(1, 1 / aspect, angleOf(edit));
  return {
    x: Math.max(0, (size.width * scale - needed.width) / 2),
    y: Math.max(0, (size.height * scale - needed.height) / 2),
  };
};

/** How far the picture can move across and down the frame, at most. */
export const reachOf = (
  edit: PictureEdit,
  size: PictureSize,
  aspect: number,
): { x: number; y: number } => {
  const free = slack(edit, size, aspect);
  const box = boxAround(free.x, free.y, angleOf(edit));
  return { x: box.width, y: box.height };
};

/** The edit with its position brought back to where the picture still fills the frame. */
const settle = (edit: PictureEdit, size: PictureSize, aspect: number): PictureEdit => {
  const angle = angleOf(edit);
  const free = slack(edit, size, aspect);
  const own = rotate(edit.x, edit.y, -angle);
  return { ...edit, ...rotate(clamp(own.x, free.x), clamp(own.y, free.y), angle) };
};

export const moveTo = (
  edit: PictureEdit,
  position: { x: number; y: number },
  size: PictureSize,
  aspect: number,
): PictureEdit => settle({ ...edit, ...position }, size, aspect);

/** Zooms, turns or straightens about the middle of the frame, so what is there stays there. */
export const reshape = (
  edit: PictureEdit,
  change: Partial<Pick<PictureEdit, 'zoom' | 'turn' | 'straighten'>>,
  size: PictureSize,
  aspect: number,
): PictureEdit => {
  const wanted = { ...edit, ...change };
  const minZoom = minZoomOf(wanted, size, aspect);
  const next = { ...wanted, zoom: Math.min(MAX_ZOOM, Math.max(minZoom, wanted.zoom)) };
  const grown = scaleOf(next, size, aspect) / scaleOf(edit, size, aspect);
  const moved = rotate(edit.x * grown, edit.y * grown, angleOf(next) - angleOf(edit));
  return settle({ ...next, ...moved }, size, aspect);
};

/** A quarter turn, clockwise or back. */
export const turnBy = (
  edit: PictureEdit,
  quarter: 90 | -90,
  size: PictureSize,
  aspect: number,
): PictureEdit =>
  reshape(
    edit,
    { turn: ((edit.turn + quarter + FULL_TURN) % FULL_TURN) as QuarterTurn },
    size,
    aspect,
  );

/** The mirror image of what the frame shows, so a turn and a tilt are mirrored as well. */
export const flip = (edit: PictureEdit): PictureEdit => ({
  ...edit,
  flipped: !edit.flipped,
  turn: ((FULL_TURN - edit.turn) % FULL_TURN) as QuarterTurn,
  straighten: edit.straighten === 0 ? 0 : -edit.straighten,
  x: edit.x === 0 ? 0 : -edit.x,
});
