import { afterEach, describe, expect, it, vi } from 'vitest';

import { isPictureType } from '../frames';
import { sendPicture } from '../upload';

const picture = new Blob(['x'], { type: 'image/webp' });
const answer = (fetchMock: () => Promise<unknown>) => {
  const mock = vi.fn(fetchMock);
  vi.stubGlobal('fetch', mock);
  return mock;
};
afterEach(() => vi.unstubAllGlobals());

describe('sendPicture', () => {
  it('puts the picture at the address, with its own type', async () => {
    const mock = answer(() => Promise.resolve({ ok: true }));

    await expect(sendPicture('https://storage.test/put?sig=1', picture)).resolves.toBe(true);
    expect(mock).toHaveBeenCalledWith('https://storage.test/put?sig=1', {
      method: 'PUT',
      body: picture,
      headers: { 'Content-Type': 'image/webp' },
    });
  });

  it('answers false when storage refuses or cannot be reached', async () => {
    answer(() => Promise.resolve({ ok: false }));
    await expect(sendPicture('https://storage.test', picture)).resolves.toBe(false);

    answer(() => Promise.reject(new TypeError('offline')));
    await expect(sendPicture('https://storage.test', picture)).resolves.toBe(false);
  });
});

describe('isPictureType', () => {
  it('takes the three kinds storage accepts and no other', () => {
    expect(['image/jpeg', 'image/png', 'image/webp'].every(isPictureType)).toBe(true);
    expect(['image/gif', 'image/svg+xml', 'image/heic', ''].some(isPictureType)).toBe(false);
  });
});
