import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UNEDITED } from '../../media/geometry';
import type { OpenedPicture } from '../../media/picture';

vi.mock('../../media/picture', () => ({ savePicture: vi.fn() }));
vi.mock('../../media/upload', () => ({ sendPicture: vi.fn() }));

const { savePicture } = await import('../../media/picture');
const { sendPicture } = await import('../../media/upload');
const { uploadPicture } = await import('../pictureUpload');

const FRAME = { aspect: 1, maxEdge: 600, minWidth: 300 };
const SAVED = new Blob(['jpeg'], { type: 'image/jpeg' });
const chosen = { picture: { width: 9, height: 9 } as OpenedPicture, edit: UNEDITED };
const requestTicket = vi.fn();
const record = vi.fn();
const upload = (picture: typeof chosen | null = chosen) =>
  uploadPicture({ chosen: picture, frame: FRAME, requestTicket, record });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(savePicture).mockResolvedValue(SAVED);
  vi.mocked(sendPicture).mockResolvedValue(true);
  requestTicket.mockResolvedValue({
    status: 'ready',
    signedUrl: 'https://storage.test/put',
    objectPath: 'categories/c1/a.jpg',
  });
  record.mockResolvedValue({ status: 'done', at: 1 });
});

describe('uploadPicture', () => {
  it('saves, asks for an address, sends and records, and answers what recording did', async () => {
    await expect(upload()).resolves.toEqual({ status: 'done', at: 1 });

    expect(savePicture).toHaveBeenCalledWith(chosen.picture, UNEDITED, FRAME);
    expect(requestTicket).toHaveBeenCalledWith('picture', 'image/jpeg');
    expect(sendPicture).toHaveBeenCalledWith('https://storage.test/put', SAVED);
    expect(record).toHaveBeenCalledWith('categories/c1/a.jpg');
  });

  it('refuses when no picture was chosen', async () => {
    await expect(upload(null)).resolves.toMatchObject({
      status: 'error',
      message: 'Choose a JPEG, PNG or WebP picture.',
    });
    expect(savePicture).not.toHaveBeenCalled();
  });

  it('stops when the edited picture cannot be made', async () => {
    vi.mocked(savePicture).mockRejectedValue(new Error('no memory'));

    await expect(upload()).resolves.toMatchObject({
      message: 'This picture could not be opened. Choose another one.',
    });
    expect(requestTicket).not.toHaveBeenCalled();
  });

  it('stops when no address is given out, with the reason', async () => {
    requestTicket.mockResolvedValue({ status: 'error', message: 'Not right now.' });

    await expect(upload()).resolves.toMatchObject({ status: 'error', message: 'Not right now.' });
    expect(sendPicture).not.toHaveBeenCalled();
  });

  it('records nothing when storage did not take the file', async () => {
    vi.mocked(sendPicture).mockResolvedValue(false);

    await expect(upload()).resolves.toMatchObject({
      message: 'The picture could not be uploaded. Try again.',
    });
    expect(record).not.toHaveBeenCalled();
  });
});
