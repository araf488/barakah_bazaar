'use client';

import { CaretsToAxisDashedVertical, RotateCcw, RotateCw, Undo2 } from 'lucide-react';
import { type PointerEvent, type ReactNode, useEffect, useId, useRef } from 'react';

import { PICTURE_COPY } from '../../lib/media/copy';
import type { PictureFrame } from '../../lib/media/frames';
import {
  flip,
  MAX_STRAIGHTEN,
  MAX_TONE,
  MAX_ZOOM,
  minZoomOf,
  moveTo,
  type PictureEdit,
  reachOf,
  reshape,
  turnBy,
  UNEDITED,
} from '../../lib/media/geometry';
import { drawPicture, type OpenedPicture, savedWidthOf } from '../../lib/media/picture';
import { QUIET_BUTTON } from '../admin/fields';

const PREVIEW_WIDTH = 640;
const PERCENT = 100;
const PRIMARY_BUTTON = 0;

function Slider({
  label,
  value,
  min,
  max,
  unit = '',
  disabled = false,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const shown = `${Math.round(value)}${unit}`;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <label htmlFor={id} className="font-semibold text-ink">
          {label}
        </label>
        <span aria-hidden="true" className="tabular-nums text-subtle">
          {shown}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        value={Math.round(value)}
        aria-valuetext={shown}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        className="block h-11 w-full cursor-pointer accent-brand disabled:cursor-default disabled:opacity-50"
      />
    </div>
  );
}

function EditButton({
  icon,
  label,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className={`${QUIET_BUTTON} disabled:opacity-50`}>
      {icon}
      {label}
    </button>
  );
}

/** The framed picture. Dragging is a shortcut: the two "Move" sliders do the same. */
function Preview({ picture, edit, frame, disabled, onChange }: PictureEditorProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const grab = useRef<{ left: number; top: number; edit: PictureEdit } | null>(null);

  useEffect(() => {
    // Kept in memory rather than on the graphics card, since the tone sliders read it back.
    const context = canvas.current?.getContext('2d', { willReadFrequently: true });
    if (context) {
      drawPicture(context, picture.preview, picture, edit, frame.aspect);
    }
  }, [picture, edit, frame]);

  const start = (event: PointerEvent<HTMLCanvasElement>) => {
    if (disabled || event.button !== PRIMARY_BUTTON) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    grab.current = { left: event.clientX, top: event.clientY, edit };
  };
  const move = (event: PointerEvent<HTMLCanvasElement>) => {
    const from = grab.current;
    const { width } = event.currentTarget.getBoundingClientRect();
    if (!from || width === 0) {
      return;
    }
    // From where the drag began, not from the last move: moves can arrive faster than renders.
    const position = {
      x: from.edit.x + (event.clientX - from.left) / width,
      y: from.edit.y + (event.clientY - from.top) / width,
    };
    onChange(moveTo(from.edit, position, picture, frame.aspect));
  };

  return (
    <canvas
      ref={canvas}
      width={PREVIEW_WIDTH}
      height={Math.round(PREVIEW_WIDTH / frame.aspect)}
      role="img"
      aria-label={PICTURE_COPY.preview}
      onPointerDown={start}
      onPointerMove={move}
      onLostPointerCapture={() => {
        grab.current = null;
      }}
      className="block h-auto w-full max-w-sm cursor-grab touch-none select-none rounded-xl border border-border active:cursor-grabbing"
    />
  );
}

export interface PictureEditorProps {
  picture: OpenedPicture;
  edit: PictureEdit;
  frame: PictureFrame;
  /** While the picture is being sent. */
  disabled?: boolean;
  onChange: (edit: PictureEdit) => void;
}

/**
 * Crops, turns, straightens and brightens a picture before it is uploaded. Knows nothing of where
 * the picture goes: `frame` gives the shape, and `savePicture` makes the file from the same edit.
 */
export function PictureEditor(props: PictureEditorProps) {
  const { picture, edit, frame, disabled = false, onChange } = props;
  const { aspect } = frame;
  const reach = reachOf(edit, picture, aspect);
  const width = savedWidthOf(picture, edit, frame);
  const hintId = useId();

  const moveSlider = (label: string, axis: 'x' | 'y') => {
    const limit = Math.round(reach[axis] * PERCENT);
    return (
      <Slider
        label={label}
        value={edit[axis] * PERCENT}
        // Never an empty range, which would put the handle at the left end instead of the middle.
        min={-Math.max(1, limit)}
        max={Math.max(1, limit)}
        unit="%"
        disabled={limit === 0}
        onChange={(value) =>
          onChange(moveTo(edit, { x: edit.x, y: edit.y, [axis]: value / PERCENT }, picture, aspect))
        }
      />
    );
  };
  const toneSlider = (label: string, part: 'brightness' | 'contrast' | 'colour') => (
    <Slider
      label={label}
      value={edit[part]}
      min={-MAX_TONE}
      max={MAX_TONE}
      onChange={(value) => onChange({ ...edit, [part]: value })}
    />
  );

  return (
    <fieldset
      disabled={disabled}
      aria-describedby={hintId}
      className="min-w-0 space-y-4 rounded-xl border border-border p-3 sm:p-4"
    >
      <legend className="mb-0 px-1 text-sm font-semibold text-ink">{PICTURE_COPY.editor}</legend>
      <p id={hintId} className="text-xs text-subtle">
        {PICTURE_COPY.editorHint}
      </p>
      <Preview {...props} />
      <p aria-live="polite" className="text-sm text-amber-900 empty:hidden">
        {width < frame.minWidth ? PICTURE_COPY.tooSmall.replace('{width}', String(width)) : null}
      </p>
      <div className="flex flex-wrap gap-2">
        <EditButton
          icon={<RotateCcw aria-hidden="true" size={16} />}
          label={PICTURE_COPY.turnLeft}
          onClick={() => onChange(turnBy(edit, -90, picture, aspect))}
        />
        <EditButton
          icon={<RotateCw aria-hidden="true" size={16} />}
          label={PICTURE_COPY.turnRight}
          onClick={() => onChange(turnBy(edit, 90, picture, aspect))}
        />
        <EditButton
          icon={<CaretsToAxisDashedVertical aria-hidden="true" size={16} />}
          label={PICTURE_COPY.flip}
          onClick={() => onChange(flip(edit))}
        />
        <EditButton
          icon={<Undo2 aria-hidden="true" size={16} />}
          label={PICTURE_COPY.reset}
          onClick={() => onChange(UNEDITED)}
        />
      </div>
      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        <Slider
          label={PICTURE_COPY.zoom}
          value={edit.zoom * PERCENT}
          min={Math.floor(minZoomOf(edit, picture, aspect) * PERCENT)}
          max={MAX_ZOOM * PERCENT}
          unit="%"
          onChange={(value) => onChange(reshape(edit, { zoom: value / PERCENT }, picture, aspect))}
        />
        <Slider
          label={PICTURE_COPY.straighten}
          value={edit.straighten}
          min={-MAX_STRAIGHTEN}
          max={MAX_STRAIGHTEN}
          unit="°"
          onChange={(value) => onChange(reshape(edit, { straighten: value }, picture, aspect))}
        />
        {moveSlider(PICTURE_COPY.across, 'x')}
        {moveSlider(PICTURE_COPY.upDown, 'y')}
      </div>
      <details className="rounded-xl border border-border px-3">
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-ink">
          {PICTURE_COPY.tone}
        </summary>
        <div className="grid gap-x-6 gap-y-2 pb-2 sm:grid-cols-2">
          {toneSlider(PICTURE_COPY.brightness, 'brightness')}
          {toneSlider(PICTURE_COPY.contrast, 'contrast')}
          {toneSlider(PICTURE_COPY.colour, 'colour')}
        </div>
      </details>
    </fieldset>
  );
}
