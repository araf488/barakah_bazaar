import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../../test/intl';
import type { OpenedPicture } from '../../../../lib/media/picture';
import { image } from './fixtures';

vi.mock('../../../../lib/admin/catalog/actions', () => ({
  imageAction: vi.fn(),
  registerImageAction: vi.fn(),
  requestUploadAction: vi.fn(),
}));

// jsdom has no canvas and opens no pictures; these two are tested with their own module.
vi.mock('../../../../lib/media/picture', async (original) => ({
  ...(await original<typeof import('../../../../lib/media/picture')>()),
  openPicture: vi.fn(),
  savePicture: vi.fn(),
  drawPicture: vi.fn(),
}));

const pictures = await import('../../../../lib/media/picture');
const actions = await import('../../../../lib/admin/catalog/actions');
const { ImagesPanel } = await import('../ImagesPanel');

const sentImage = (call = 0) =>
  Object.fromEntries(
    vi.mocked(actions.imageAction as (p: unknown, f: FormData) => unknown).mock.calls[
      call
    ]![1] as FormData,
  );

const PNG = () => new File(['png-bytes'], 'pack.png', { type: 'image/png' });

const OPENED = { full: {}, preview: {}, width: 1200, height: 1200 } as OpenedPicture;
const SAVED = new Blob(['webp-bytes'], { type: 'image/webp' });

/** Picks a file and waits until it is open in the editor. */
const choose = async (file: File) => {
  fireEvent.change(screen.getByLabelText('Picture file (JPEG, PNG or WebP)'), {
    target: { files: [file] },
  });
  await screen.findByRole('group', { name: 'Edit the picture' });
};
const submitUpload = () => fireEvent.click(screen.getByRole('button', { name: 'Add a picture' }));

const fetchMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.mocked(pictures.openPicture).mockResolvedValue(OPENED);
  vi.mocked(pictures.savePicture).mockResolvedValue(SAVED);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ImagesPanel, existing pictures', () => {
  it('shows each picture with its description, marking the main one', () => {
    renderWithIntl(
      <ImagesPanel
        productId="p1"
        images={[
          image({ id: 'i1', isPrimary: true }),
          image({ id: 'i2', url: 'https://cdn.test/b.png', altText: null, isPrimary: false }),
        ]}
      />,
    );

    expect(screen.getByRole('img', { name: 'Front of the pack' })).toHaveAttribute(
      'src',
      'https://cdn.test/a.png',
    );
    expect(screen.getAllByText('Main picture')).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Make main picture' })).toHaveLength(1);
    expect(screen.getAllByLabelText('Description for screen readers')[0]).toHaveValue(
      'Front of the pack',
    );
  });

  it('says there are no pictures', () => {
    renderWithIntl(<ImagesPanel productId="p1" images={[]} />);

    expect(screen.getByText('No pictures yet.')).toBeInTheDocument();
  });

  it('saves the description', async () => {
    vi.mocked(actions.imageAction).mockResolvedValue({ status: 'done', at: 1 });
    renderWithIntl(<ImagesPanel productId="p1" images={[image()]} />);

    fireEvent.change(screen.getAllByLabelText('Description for screen readers')[0]!, {
      target: { value: 'Back of the pack' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save description' }));

    await waitFor(() => expect(actions.imageAction).toHaveBeenCalled());
    expect(sentImage()).toEqual({ imageId: 'i1', altText: 'Back of the pack', intent: 'alt' });
    expect(await screen.findByRole('status')).toHaveTextContent('Picture updated.');
  });

  it('sends the make-main intent', async () => {
    vi.mocked(actions.imageAction).mockResolvedValue({ status: 'done', at: 1 });
    renderWithIntl(<ImagesPanel productId="p1" images={[image({ id: 'i2', isPrimary: false })]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Make main picture' }));

    await waitFor(() => expect(actions.imageAction).toHaveBeenCalled());
    expect(sentImage()).toMatchObject({ imageId: 'i2', intent: 'primary' });
  });

  it('asks before removing, and sends nothing until confirmed', async () => {
    vi.mocked(actions.imageAction).mockResolvedValue({ status: 'done', at: 1 });
    renderWithIntl(<ImagesPanel productId="p1" images={[image()]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(actions.imageAction).not.toHaveBeenCalled();
    expect(
      screen.getByRole('group', {
        name: 'Remove this picture? It disappears from the shop at once and cannot be brought back.',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save description' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    await waitFor(() => expect(actions.imageAction).toHaveBeenCalled());
    expect(sentImage()).toMatchObject({ imageId: 'i1', intent: 'delete' });
  });

  it('goes back to the buttons on Keep it, sending nothing', () => {
    renderWithIntl(<ImagesPanel productId="p1" images={[image()]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));

    expect(screen.getByRole('button', { name: 'Save description' })).toBeInTheDocument();
    expect(screen.queryByRole('group')).toBeNull();
    expect(actions.imageAction).not.toHaveBeenCalled();
  });

  it('shows the API’s refusal', async () => {
    vi.mocked(actions.imageAction).mockResolvedValue({
      status: 'error',
      message: 'A live product needs a picture.',
      at: 1,
    });
    renderWithIntl(<ImagesPanel productId="p1" images={[image()]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('A live product needs a picture.');
  });
});

describe('ImagesPanel, uploading', () => {
  it('sends the edited picture, not the chosen file, then records it as the main picture', async () => {
    vi.mocked(actions.requestUploadAction).mockResolvedValue({
      status: 'ready',
      signedUrl: 'https://storage.test/put?sig=1',
      objectPath: 'products/p1/pack.png',
    });
    fetchMock.mockResolvedValue({ ok: true });
    vi.mocked(actions.registerImageAction).mockResolvedValue({ status: 'done', at: 1 });
    renderWithIntl(<ImagesPanel productId="p1" images={[]} />);
    await choose(PNG());
    fireEvent.click(screen.getByRole('button', { name: 'Turn right' }));
    fireEvent.change(screen.getByLabelText('Description for screen readers'), {
      target: { value: 'A pack' },
    });
    submitUpload();

    expect(await screen.findByText('Picture added.')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Edit the picture' })).toBeNull();
    expect(actions.requestUploadAction).toHaveBeenCalledWith('p1', 'picture', 'image/webp');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://storage.test/put?sig=1');
    expect(init).toMatchObject({
      method: 'PUT',
      body: SAVED,
      headers: { 'Content-Type': 'image/webp' },
    });
    expect(pictures.savePicture).toHaveBeenCalledWith(
      OPENED,
      expect.objectContaining({ zoom: 1, turn: 90 }),
      { aspect: 1, maxEdge: 1600, minWidth: 600 },
    );
    expect(actions.registerImageAction).toHaveBeenCalledWith(
      'p1',
      'products/p1/pack.png',
      'A pack',
      true,
    );
  });

  it('records a later picture as not the main one', async () => {
    vi.mocked(actions.requestUploadAction).mockResolvedValue({
      status: 'ready',
      signedUrl: 'https://storage.test/put',
      objectPath: 'products/p1/pack.png',
    });
    fetchMock.mockResolvedValue({ ok: true });
    vi.mocked(actions.registerImageAction).mockResolvedValue({ status: 'done', at: 1 });
    renderWithIntl(<ImagesPanel productId="p1" images={[image()]} />);
    await choose(PNG());
    submitUpload();

    await waitFor(() => expect(actions.registerImageAction).toHaveBeenCalled());
    expect(actions.registerImageAction).toHaveBeenCalledWith(
      'p1',
      'products/p1/pack.png',
      '',
      false,
    );
  });

  it('refuses a file of another kind before any call', async () => {
    renderWithIntl(<ImagesPanel productId="p1" images={[]} />);
    fireEvent.change(screen.getByLabelText('Picture file (JPEG, PNG or WebP)'), {
      target: { files: [new File(['x'], 'pack.gif', { type: 'image/gif' })] },
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Choose a JPEG, PNG or WebP picture.',
    );
    submitUpload();
    await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2));
    expect(pictures.openPicture).not.toHaveBeenCalled();
    expect(actions.requestUploadAction).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(actions.registerImageAction).not.toHaveBeenCalled();
  });

  it('says so when the edited picture cannot be made, before any call', async () => {
    vi.mocked(pictures.savePicture).mockRejectedValue(new Error('no memory'));
    renderWithIntl(<ImagesPanel productId="p1" images={[]} />);
    await choose(PNG());
    submitUpload();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This picture could not be opened. Choose another one.',
    );
    expect(actions.requestUploadAction).not.toHaveBeenCalled();
  });

  it('refuses when no file was chosen', async () => {
    renderWithIntl(<ImagesPanel productId="p1" images={[]} />);
    submitUpload();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Choose a JPEG, PNG or WebP picture.',
    );
    expect(actions.requestUploadAction).not.toHaveBeenCalled();
  });

  it('shows the API’s reason when it will not hand out an upload address', async () => {
    vi.mocked(actions.requestUploadAction).mockResolvedValue({
      status: 'error',
      message: 'A product holds at most 10 pictures.',
    });
    renderWithIntl(<ImagesPanel productId="p1" images={[]} />);
    await choose(PNG());
    submitUpload();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A product holds at most 10 pictures.',
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(actions.registerImageAction).not.toHaveBeenCalled();
  });

  it('says the picture could not be uploaded when storage refuses it, and records nothing', async () => {
    vi.mocked(actions.requestUploadAction).mockResolvedValue({
      status: 'ready',
      signedUrl: 'https://storage.test/put',
      objectPath: 'o',
    });
    fetchMock.mockResolvedValue({ ok: false, status: 403 });
    renderWithIntl(<ImagesPanel productId="p1" images={[]} />);
    await choose(PNG());
    submitUpload();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The picture could not be uploaded. Try again.',
    );
    expect(actions.registerImageAction).not.toHaveBeenCalled();
  });

  it('says the same when the network fails', async () => {
    vi.mocked(actions.requestUploadAction).mockResolvedValue({
      status: 'ready',
      signedUrl: 'https://storage.test/put',
      objectPath: 'o',
    });
    fetchMock.mockRejectedValue(new TypeError('offline'));
    renderWithIntl(<ImagesPanel productId="p1" images={[]} />);
    await choose(PNG());
    submitUpload();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The picture could not be uploaded. Try again.',
    );
    expect(actions.registerImageAction).not.toHaveBeenCalled();
  });

  it('shows the API’s refusal to record the picture', async () => {
    vi.mocked(actions.requestUploadAction).mockResolvedValue({
      status: 'ready',
      signedUrl: 'https://storage.test/put',
      objectPath: 'o',
    });
    fetchMock.mockResolvedValue({ ok: true });
    vi.mocked(actions.registerImageAction).mockResolvedValue({
      status: 'error',
      message: 'A product holds at most 10 pictures.',
      at: 1,
    });
    renderWithIntl(<ImagesPanel productId="p1" images={[]} />);
    await choose(PNG());
    submitUpload();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A product holds at most 10 pictures.',
    );
  });
});
