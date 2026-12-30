import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { OpenedPicture } from '../../../lib/media/picture';
import type { ChosenPicture } from '../PicturePicker';

vi.mock('../../../lib/media/picture', async (original) => ({
  ...(await original<typeof import('../../../lib/media/picture')>()),
  openPicture: vi.fn(),
}));

const { openPicture } = await import('../../../lib/media/picture');
const { PicturePicker } = await import('../PicturePicker');

const FRAME = { aspect: 1, maxEdge: 1600, minWidth: 600 };
const opened = (width: number) =>
  ({ full: {}, preview: {}, width, height: width }) as OpenedPicture;
const file = (type: string) => new File(['x'], 'a', { type });

let chosen: ChosenPicture | null;
function Form() {
  const [value, setValue] = useState<ChosenPicture | null>(null);
  chosen = value;
  return <PicturePicker frame={FRAME} chosen={value} onChange={setValue} />;
}
const pick = (...files: File[]) =>
  fireEvent.change(screen.getByLabelText('Picture file (JPEG, PNG or WebP)'), {
    target: { files },
  });

beforeEach(() => {
  vi.mocked(openPicture).mockReset();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => vi.restoreAllMocks());

describe('PicturePicker', () => {
  it('opens a chosen picture in the editor and keeps each edit', async () => {
    vi.mocked(openPicture).mockResolvedValue(opened(900));
    render(<Form />);

    pick(file('image/jpeg'));
    expect(screen.getByRole('status')).toHaveTextContent('Opening the picture…');
    fireEvent.click(await screen.findByRole('button', { name: 'Turn right' }));

    expect(screen.queryByRole('status')).toBeNull();
    expect(chosen!.picture.width).toBe(900);
    expect(chosen!.edit.turn).toBe(90);
  });

  it.each(['image/gif', 'application/pdf', 'image/svg+xml', ''])('refuses %j', async (type) => {
    render(<Form />);

    pick(file(type));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Choose a JPEG, PNG or WebP picture.',
    );
    expect(openPicture).not.toHaveBeenCalled();
    expect(chosen).toBeNull();
  });

  it('says when a file cannot be opened, and forgets the picture before it', async () => {
    vi.mocked(openPicture).mockResolvedValueOnce(opened(900));
    vi.mocked(openPicture).mockRejectedValueOnce(new Error('damaged'));
    render(<Form />);
    pick(file('image/png'));
    await screen.findByRole('group', { name: 'Edit the picture' });

    pick(file('image/png'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This picture could not be opened. Choose another one.',
    );
    expect(chosen).toBeNull();
  });

  it('keeps the last picture chosen, whichever opens first', async () => {
    let openSlow: (picture: OpenedPicture) => void = () => undefined;
    vi.mocked(openPicture).mockReturnValueOnce(
      new Promise((resolve) => {
        openSlow = resolve;
      }),
    );
    vi.mocked(openPicture).mockResolvedValueOnce(opened(700));
    render(<Form />);

    pick(file('image/png'));
    pick(file('image/webp'));
    await waitFor(() => expect(chosen?.picture.width).toBe(700));
    await act(async () => {
      openSlow(opened(100));
      await new Promise((done) => setTimeout(done));
    });

    expect(chosen!.picture.width).toBe(700);
  });
});
