import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type PictureEdit, UNEDITED } from '../../../lib/media/geometry';
import type { OpenedPicture } from '../../../lib/media/picture';
import { PictureEditor } from '../PictureEditor';

const FRAME = { aspect: 1, maxEdge: 1600, minWidth: 600 };
const WIDE = { full: {}, preview: {}, width: 2000, height: 1000 } as OpenedPicture;

const onChange = vi.fn<(edit: PictureEdit) => void>();
const show = (edit: Partial<PictureEdit> = {}, picture = WIDE, disabled = false) =>
  render(
    <PictureEditor
      picture={picture}
      edit={{ ...UNEDITED, ...edit }}
      frame={FRAME}
      disabled={disabled}
      onChange={onChange}
    />,
  );
const slide = (name: string, value: number) =>
  fireEvent.change(screen.getByRole('slider', { name }), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  onChange.mockReset();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => vi.restoreAllMocks());

describe('PictureEditor', () => {
  it.each([
    ['Zoom', 200, { zoom: 2 }],
    ['Straighten', -5, { straighten: -5 }],
    ['Brightness', 20, { brightness: 20 }],
    ['Contrast', -10, { contrast: -10 }],
    ['Colour strength', 50, { colour: 50 }],
    ['Move left or right', 30, { x: 0.3 }],
  ])('%s changes the edit', (name, value, expected) => {
    show();

    slide(name, value);

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]![0]).toMatchObject(expected);
  });

  it('turns, flips and undoes everything', () => {
    show({ brightness: 10 });

    press('Turn left');
    press('Turn right');
    press('Flip');
    press('Undo all edits');

    const edits = onChange.mock.calls.map(([edit]) => edit);
    expect(edits[0]).toMatchObject({ turn: 270, brightness: 10 });
    expect(edits[1]).toMatchObject({ turn: 90 });
    expect(edits[2]).toMatchObject({ flipped: true });
    expect(edits[3]).toEqual(UNEDITED);
  });

  it('lets the zoom go down to the whole picture, and names the values', () => {
    show();

    const zoom = screen.getByRole('slider', { name: 'Zoom' });
    expect(zoom).toHaveAttribute('min', '50');
    expect(zoom).toHaveAttribute('max', '400');
    expect(zoom).toHaveAttribute('aria-valuetext', '100%');
    expect(screen.getByRole('slider', { name: 'Straighten' })).toHaveAttribute(
      'aria-valuetext',
      '0°',
    );
  });

  it('offers no move in a direction with nowhere to go', () => {
    show();

    expect(screen.getByRole('slider', { name: 'Move left or right' })).toBeEnabled();
    expect(screen.getByRole('slider', { name: 'Move up or down' })).toBeDisabled();
    // In the middle of its track, not at the left end.
    expect(screen.getByRole('slider', { name: 'Move up or down' })).toHaveAttribute('min', '-1');
  });

  it('warns when few pixels are left, and only then', () => {
    const { unmount } = show();
    expect(screen.queryByText(/may look blurred/)).toBeNull();
    unmount();

    show({ zoom: 4 });

    expect(
      screen.getByText(
        'Only 250 pixels across: this may look blurred in the shop. Zoom out, or choose a larger picture.',
      ),
    ).toBeInTheDocument();
  });

  describe('dragging', () => {
    const canvas = () => screen.getByRole('img', { name: 'The picture as the shop will show it' });
    const pointer = (kind: string, clientX: number, clientY: number, button = 0) =>
      fireEvent(
        canvas(),
        Object.assign(new MouseEvent(kind, { bubbles: true, clientX, clientY, button }), {
          pointerId: 1,
        }),
      );

    beforeEach(() => {
      HTMLCanvasElement.prototype.setPointerCapture = vi.fn();
      vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({
        width: 200,
      } as DOMRect);
    });

    it('moves the picture with the pointer, from where the drag began', () => {
      function Form() {
        const [edit, setEdit] = useState<PictureEdit>({ ...UNEDITED, zoom: 2, x: 0.1 });
        onChange.mockImplementation(setEdit);
        return <PictureEditor picture={WIDE} edit={edit} frame={FRAME} onChange={onChange} />;
      }
      render(<Form />);

      pointer('pointerdown', 50, 50);
      pointer('pointermove', 70, 40);
      pointer('pointermove', 90, 30);

      const last = onChange.mock.calls.at(-1)![0];
      expect(last.x).toBeCloseTo(0.3);
      expect(last.y).toBeCloseTo(-0.1);
    });

    it('stops when let go, and ignores the other buttons', () => {
      show();
      pointer('pointerdown', 50, 50, 2);
      pointer('pointermove', 70, 50);
      pointer('pointerdown', 50, 50);
      pointer('lostpointercapture', 50, 50);
      pointer('pointermove', 70, 50);

      expect(onChange).not.toHaveBeenCalled();
    });

    it('does nothing while the picture is being sent', () => {
      show({}, WIDE, true);
      pointer('pointerdown', 50, 50);
      pointer('pointermove', 70, 50);

      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Flip' })).toBeDisabled();
    });
  });
});
