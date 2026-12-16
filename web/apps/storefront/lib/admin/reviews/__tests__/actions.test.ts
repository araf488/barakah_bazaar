import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));
vi.mock('../../session', () => ({ staffCaller: vi.fn() }));
vi.mock('../api', () => ({ staffReviewApi: { moderate: vi.fn() } }));

const { moderateReviewAction } = await import('../actions');
const { staffCaller } = await import('../../session');
const { staffReviewApi: api } = await import('../api');

const CALLER = { deviceId: 'd', accessToken: 'at' };
const IDLE = { status: 'idle' } as const;
const OK = { ok: true, data: { id: 'r1' } } as const;
const SIGNED_OUT = 'Your session has ended. Sign in again to continue.';
const INVALID = 'Something in the form is not right. Reload the page and try again.';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(staffCaller).mockResolvedValue(CALLER);
});

describe('moderateReviewAction', () => {
  it.each([
    { fields: { decision: 'publish' } },
    { fields: { reviewId: 'r1' } },
    { fields: { reviewId: 'r1', decision: 'approve' } },
    { fields: { reviewId: '  ', decision: 'reject' } },
  ])('refuses an invalid form %j without calling the API', async ({ fields }) => {
    await expect(moderateReviewAction(IDLE, form(fields))).resolves.toMatchObject({
      status: 'error',
      message: INVALID,
    });
    expect(api.moderate).not.toHaveBeenCalled();
  });

  it('refuses a note over 500 characters', async () => {
    await expect(
      moderateReviewAction(
        IDLE,
        form({ reviewId: 'r1', decision: 'publish', note: 'x'.repeat(501) }),
      ),
    ).resolves.toMatchObject({
      message: 'The note is too long: keep it to 500 characters.',
    });
    expect(api.moderate).not.toHaveBeenCalled();
  });

  it('accepts a note of exactly 500 characters', async () => {
    vi.mocked(api.moderate).mockResolvedValue(OK);

    await expect(
      moderateReviewAction(
        IDLE,
        form({ reviewId: 'r1', decision: 'publish', note: 'x'.repeat(500) }),
      ),
    ).rejects.toThrow('REDIRECT:');
    expect(api.moderate).toHaveBeenCalledWith(CALLER, 'r1', 'publish', 'x'.repeat(500));
  });

  it('says the session ended without a staff session', async () => {
    vi.mocked(staffCaller).mockResolvedValue(null);

    await expect(
      moderateReviewAction(IDLE, form({ reviewId: 'r1', decision: 'publish' })),
    ).resolves.toMatchObject({ message: SIGNED_OUT });
    expect(api.moderate).not.toHaveBeenCalled();
  });

  it('shows the API’s reason for a 400', async () => {
    vi.mocked(api.moderate).mockResolvedValue({
      ok: false,
      status: 400,
      message: 'This review has already been moderated.',
    });

    await expect(
      moderateReviewAction(IDLE, form({ reviewId: 'r1', decision: 'reject' })),
    ).resolves.toMatchObject({
      status: 'error',
      message: 'This review has already been moderated.',
    });
  });

  it('gives a fixed sentence for a 403', async () => {
    vi.mocked(api.moderate).mockResolvedValue({ ok: false, status: 403, message: 'secret' });

    await expect(
      moderateReviewAction(IDLE, form({ reviewId: 'r1', decision: 'reject' })),
    ).resolves.toMatchObject({ message: 'Your role cannot do this.' });
  });

  it('decides with the trimmed note, or none, and returns to the first waiting page', async () => {
    vi.mocked(api.moderate).mockResolvedValue(OK);

    await expect(
      moderateReviewAction(IDLE, form({ reviewId: 'r1', decision: 'publish', note: ' fine ' })),
    ).rejects.toThrow('REDIRECT:/admin/reviews?moderated=publish');
    expect(api.moderate).toHaveBeenLastCalledWith(CALLER, 'r1', 'publish', 'fine');

    await expect(
      moderateReviewAction(IDLE, form({ reviewId: 'r2', decision: 'reject', note: '   ' })),
    ).rejects.toThrow('REDIRECT:/admin/reviews?moderated=reject');
    expect(api.moderate).toHaveBeenLastCalledWith(CALLER, 'r2', 'reject', null);
  });

  it('reloads the queue it came from, keeping the filter and the page', async () => {
    vi.mocked(api.moderate).mockResolvedValue(OK);

    await expect(
      moderateReviewAction(
        IDLE,
        form({ reviewId: 'r1', decision: 'reject', filter: 'ALL', page: '2' }),
      ),
    ).rejects.toThrow('REDIRECT:/admin/reviews?status=ALL&page=2&moderated=reject');
  });

  it('falls back to the waiting queue for an unreadable filter and page', async () => {
    vi.mocked(api.moderate).mockResolvedValue(OK);

    await expect(
      moderateReviewAction(
        IDLE,
        form({ reviewId: 'r1', decision: 'publish', filter: 'bogus', page: 'x' }),
      ),
    ).rejects.toThrow('REDIRECT:/admin/reviews?moderated=publish');
  });
});
