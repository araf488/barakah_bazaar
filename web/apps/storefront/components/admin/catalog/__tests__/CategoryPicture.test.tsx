import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../../test/intl';
import type { OpenedPicture } from '../../../../lib/media/picture';
import { category } from './fixtures';

vi.mock('../../../../lib/admin/catalog/actions', () => ({
  requestCategoryUploadAction: vi.fn(),
  setCategoryImageAction: vi.fn(),
  removeCategoryImageAction: vi.fn(),
}));

// jsdom has no canvas and opens no pictures; these are tested with their own module.
vi.mock('../../../../lib/media/picture', async (original) => ({
  ...(await original<typeof import('../../../../lib/media/picture')>()),
  openPicture: vi.fn(),
  savePicture: vi.fn(),
  drawPicture: vi.fn(),
}));

const pictures = await import('../../../../lib/media/picture');
const actions = await import('../../../../lib/admin/catalog/actions');
const { CategoryPicture } = await import('../CategoryPicture');

const OPENED = { full: {}, preview: {}, width: 1200, height: 1200 } as OpenedPicture;
const SAVED = new Blob(['webp-bytes'], { type: 'image/webp' });
const DONE = { status: 'done', at: 1 } as const;
const fetchMock = vi.fn();

const dates = (imageUrl: string | null) => category({ id: 'c1', nameEn: 'Dates', imageUrl });
const button = (name: string) => screen.getByRole('button', { name });
const choose = async () => {
  fireEvent.change(screen.getByLabelText('Picture file (JPEG, PNG or WebP)'), {
    target: { files: [new File(['png'], 'dates.png', { type: 'image/png' })] },
  });
  await screen.findByRole('group', { name: 'Edit the picture' });
};

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockReset().mockResolvedValue({ ok: true });
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.mocked(pictures.openPicture).mockResolvedValue(OPENED);
  vi.mocked(pictures.savePicture).mockResolvedValue(SAVED);
  vi.mocked(actions.requestCategoryUploadAction).mockResolvedValue({
    status: 'ready',
    signedUrl: 'https://storage.test/put?sig=1',
    objectPath: 'categories/c1/new.webp',
  });
  vi.mocked(actions.setCategoryImageAction).mockResolvedValue(DONE);
  vi.mocked(actions.removeCategoryImageAction).mockResolvedValue(DONE);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('CategoryPicture', () => {
  it('shows the picture the category has, one that ships with the shop too', () => {
    renderWithIntl(<CategoryPicture category={dates('/images/products/dates.webp')} />);

    expect(screen.getByRole('img', { name: 'The picture of Dates' })).toHaveAttribute(
      'src',
      '/images/products/dates.webp',
    );
    expect(button('Replace the picture')).toBeEnabled();
    expect(button('Remove the picture')).toBeEnabled();
  });

  it('says what the home page shows without one, and has nothing to remove', () => {
    renderWithIntl(<CategoryPicture category={dates(null)} />);

    expect(
      screen.getByText('No picture yet. The home page shows the first letter of the name instead.'),
    ).toBeInTheDocument();
    expect(button('Add this picture')).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Remove the picture' })).toBeNull();
  });

  it('uploads the edited picture in the size of a home page tile, then records it', async () => {
    renderWithIntl(<CategoryPicture category={dates(null)} />);
    await choose();
    fireEvent.click(button('Turn right'));
    fireEvent.click(button('Add this picture'));

    expect(await screen.findByRole('status')).toHaveTextContent('Picture saved.');
    expect(pictures.savePicture).toHaveBeenCalledWith(
      OPENED,
      expect.objectContaining({ turn: 90 }),
      { aspect: 1, maxEdge: 600, minWidth: 300 },
    );
    expect(actions.requestCategoryUploadAction).toHaveBeenCalledWith('c1', 'picture', 'image/webp');
    expect(fetchMock.mock.calls).toEqual([
      [
        'https://storage.test/put?sig=1',
        { method: 'PUT', body: SAVED, headers: { 'Content-Type': 'image/webp' } },
      ],
    ]);
    expect(actions.setCategoryImageAction).toHaveBeenCalledWith('c1', 'categories/c1/new.webp');
    expect(screen.queryByRole('group', { name: 'Edit the picture' })).toBeNull();
  });

  it('keeps the edited picture after a refusal, so it can be sent again', async () => {
    vi.mocked(actions.setCategoryImageAction).mockResolvedValue({
      status: 'error',
      message: 'The picture file could not be deleted.',
      at: 1,
    });
    renderWithIntl(<CategoryPicture category={dates('https://images.test/old.webp')} />);
    await choose();
    fireEvent.click(button('Replace the picture'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The picture file could not be deleted.',
    );
    expect(screen.getByRole('group', { name: 'Edit the picture' })).toBeInTheDocument();
  });

  it('asks before removing, naming the category, and sends nothing until confirmed', async () => {
    renderWithIntl(<CategoryPicture category={dates('https://images.test/old.webp')} />);
    fireEvent.click(button('Remove the picture'));

    expect(
      screen.getByRole('group', {
        name: 'Remove the picture of Dates? It cannot be brought back.',
      }),
    ).toBeInTheDocument();
    expect(actions.removeCategoryImageAction).not.toHaveBeenCalled();

    fireEvent.click(button('Yes, remove'));
    expect(await screen.findByRole('status')).toHaveTextContent('Picture removed.');
    expect(actions.removeCategoryImageAction).toHaveBeenCalledWith('c1');
  });

  it('goes back on Keep it, sending nothing', () => {
    renderWithIntl(<CategoryPicture category={dates('https://images.test/old.webp')} />);
    fireEvent.click(button('Remove the picture'));
    fireEvent.click(button('Keep it'));

    expect(button('Remove the picture')).toBeInTheDocument();
    expect(screen.queryByRole('group')).toBeNull();
    expect(actions.removeCategoryImageAction).not.toHaveBeenCalled();
  });

  it('holds both buttons while one is working', async () => {
    let answer: (state: typeof DONE) => void = () => {};
    vi.mocked(actions.removeCategoryImageAction).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    renderWithIntl(<CategoryPicture category={dates('https://images.test/old.webp')} />);
    fireEvent.click(button('Remove the picture'));
    fireEvent.click(button('Yes, remove'));

    expect(await screen.findByRole('button', { name: 'Removing…' })).toBeDisabled();
    expect(button('Replace the picture')).toBeDisabled();
    answer(DONE);
    await waitFor(() => expect(button('Replace the picture')).toBeEnabled());
  });
});
