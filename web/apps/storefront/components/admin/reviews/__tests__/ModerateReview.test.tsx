import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../lib/admin/reviews/actions', () => ({ moderateReviewAction: vi.fn() }));

const actions = await import('../../../../lib/admin/reviews/actions');
const { ModerateReview } = await import('../ModerateReview');

const sent = (call = 0) =>
  Object.fromEntries(
    vi.mocked(actions.moderateReviewAction as (p: unknown, f: FormData) => unknown).mock.calls[
      call
    ]![1] as FormData,
  );

beforeEach(() => vi.clearAllMocks());

describe('ModerateReview', () => {
  it('shows the note field and both decisions', () => {
    render(<ModerateReview reviewId="r1" filter="PENDING" page={1} />);

    expect(screen.getByLabelText('Internal note (optional)')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Publish' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeEnabled();
  });

  it('publishes with the note, the review and the queue it came from', async () => {
    vi.mocked(actions.moderateReviewAction).mockResolvedValue({ status: 'idle' });
    render(<ModerateReview reviewId="r1" filter="ALL" page={2} />);
    fireEvent.change(screen.getByLabelText('Internal note (optional)'), {
      target: { value: 'Genuine buyer' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

    await waitFor(() => expect(actions.moderateReviewAction).toHaveBeenCalledTimes(1));
    expect(sent()).toEqual({
      reviewId: 'r1',
      filter: 'ALL',
      page: '2',
      note: 'Genuine buyer',
      decision: 'publish',
    });
  });

  it('rejects when Reject is the pressed button', async () => {
    vi.mocked(actions.moderateReviewAction).mockResolvedValue({ status: 'idle' });
    render(<ModerateReview reviewId="r9" filter="PENDING" page={1} />);

    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));

    await waitFor(() => expect(actions.moderateReviewAction).toHaveBeenCalledTimes(1));
    expect(sent()).toMatchObject({ reviewId: 'r9', decision: 'reject', note: '' });
  });

  it('shows a refusal beside the review and keeps the note', async () => {
    vi.mocked(actions.moderateReviewAction).mockResolvedValue({
      status: 'error',
      message: 'This review has already been moderated.',
      at: 1,
    });
    render(<ModerateReview reviewId="r1" filter="PENDING" page={1} />);
    fireEvent.change(screen.getByLabelText('Internal note (optional)'), {
      target: { value: 'My note' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This review has already been moderated.',
    );
    expect(screen.getByLabelText('Internal note (optional)')).toHaveValue('My note');
  });
});
