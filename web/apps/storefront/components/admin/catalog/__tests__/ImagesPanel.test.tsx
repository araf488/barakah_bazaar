import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../../test/intl';
import { image } from './fixtures';

vi.mock('../../../../lib/admin/catalog/actions', () => ({
  imageAction: vi.fn(),
  registerImageAction: vi.fn(),
  requestUploadAction: vi.fn(),
}));

const actions = await import('../../../../lib/admin/catalog/actions');
const { ImagesPanel } = await import('../ImagesPanel');

const sentImage = (call = 0) =>
  Object.fromEntries(
    vi.mocked(actions.imageAction as (p: unknown, f: FormData) => unknown).mock.calls[
      call
    ]![1] as FormData,
  );

const PNG = () => new File(['png-bytes'], 'pack.png', { type: 'image/png' });

// jsdom's FormData ignores a `files` list that a test assigns to a file input (it cannot build a
// FileList), so the chosen file is added to the uploader's FormData by this stand-in.
const RealFormData = globalThis.FormData;
let chosen: File | null = null;
class FormDataWithChosenFile extends RealFormData {
  constructor(form?: HTMLFormElement, submitter?: HTMLElement | null) {
    super(form, submitter);
    if (form?.querySelector('input[type=file]') && chosen) {
      this.set('file', chosen);
    }
  }
}
const choose = (file: File) => {
  chosen = file;
};
const submitUpload = () => fireEvent.click(screen.getByRole('button', { name: 'Add a picture' }));

const fetchMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockReset();
  chosen = null;
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('FormData', FormDataWithChosenFile);
});
afterEach(() => vi.unstubAllGlobals());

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
        name: 'Remove this picture? It disappears from the shop at once.',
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
  it('asks for an address, sends the file there, then records it as the main picture', async () => {
    vi.mocked(actions.requestUploadAction).mockResolvedValue({
      status: 'ready',
      signedUrl: 'https://storage.test/put?sig=1',
      objectPath: 'products/p1/pack.png',
    });
    fetchMock.mockResolvedValue({ ok: true });
    vi.mocked(actions.registerImageAction).mockResolvedValue({ status: 'done', at: 1 });
    renderWithIntl(<ImagesPanel productId="p1" images={[]} />);
    const file = PNG();
    choose(file);
    fireEvent.change(screen.getByLabelText('Description for screen readers'), {
      target: { value: 'A pack' },
    });
    submitUpload();

    expect(await screen.findByRole('status')).toHaveTextContent('Picture added.');
    expect(actions.requestUploadAction).toHaveBeenCalledWith('p1', 'pack.png', 'image/png');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://storage.test/put?sig=1');
    expect(init).toMatchObject({
      method: 'PUT',
      body: file,
      headers: { 'Content-Type': 'image/png' },
    });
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
    choose(PNG());
    submitUpload();

    await waitFor(() => expect(actions.registerImageAction).toHaveBeenCalled());
    expect(actions.registerImageAction).toHaveBeenCalledWith(
      'p1',
      'products/p1/pack.png',
      '',
      false,
    );
  });

  it.each([
    ['pack.gif', 'image/gif'],
    ['doc.pdf', 'application/pdf'],
  ])('refuses %s before any call', async (name, type) => {
    renderWithIntl(<ImagesPanel productId="p1" images={[]} />);
    choose(new File(['x'], name, { type }));
    submitUpload();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Choose a JPEG, PNG or WebP picture.',
    );
    expect(actions.requestUploadAction).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(actions.registerImageAction).not.toHaveBeenCalled();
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
    choose(PNG());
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
    choose(PNG());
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
    choose(PNG());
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
    choose(PNG());
    submitUpload();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A product holds at most 10 pictures.',
    );
  });
});
