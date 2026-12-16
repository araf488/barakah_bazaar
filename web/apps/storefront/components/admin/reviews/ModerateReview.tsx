'use client';

import { type FormEvent, startTransition, useActionState } from 'react';

import { moderateReviewAction } from '../../../lib/admin/reviews/actions';
import { REVIEWS_COPY } from '../../../lib/admin/reviews/copy';
import { MODERATION_NOTE_MAX_LENGTH, type ReviewFilter } from '../../../lib/admin/reviews/rules';
import { IDLE } from '../../../lib/admin/staffCall';
import { AdminTextArea, DANGER_BUTTON } from '../fields';
import { StaffNotice } from '../StaffNotice';

/** Sends the form with the pressed button, which names the decision, and keeps a refused note. */
const submitWithButton = (
  event: FormEvent<HTMLFormElement>,
  dispatch: (form: FormData) => void,
) => {
  event.preventDefault();
  const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
  startTransition(() => dispatch(data));
};

/**
 * Publish or reject one waiting review, with an optional note only staff see. A success reloads
 * the queue, which says what happened; a refusal stays here, beside the review it is about.
 */
export function ModerateReview({
  reviewId,
  filter,
  page,
}: {
  reviewId: string;
  filter: ReviewFilter;
  page: number;
}) {
  const [state, action, pending] = useActionState(moderateReviewAction, IDLE);

  return (
    <form
      action={action}
      onSubmit={(event) => submitWithButton(event, action)}
      noValidate
      className="space-y-3 border-t border-border pt-3"
    >
      <input type="hidden" name="reviewId" value={reviewId} />
      <input type="hidden" name="filter" value={filter} />
      <input type="hidden" name="page" value={String(page)} />
      <AdminTextArea
        label={REVIEWS_COPY.noteLabel}
        name="note"
        maxLength={MODERATION_NOTE_MAX_LENGTH}
        rows={2}
        hint={REVIEWS_COPY.noteHint}
      />
      {/* Only a refusal shows here: a decision reloads the queue, which announces it. */}
      <StaffNotice state={state} done="" />
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          name="decision"
          value="publish"
          disabled={pending}
          className="inline-flex min-h-11 items-center rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-light disabled:opacity-50"
        >
          {REVIEWS_COPY.publish}
        </button>
        <button
          type="submit"
          name="decision"
          value="reject"
          disabled={pending}
          className={DANGER_BUTTON}
        >
          {REVIEWS_COPY.reject}
        </button>
      </div>
    </form>
  );
}
