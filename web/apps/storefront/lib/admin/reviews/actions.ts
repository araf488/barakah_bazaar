'use server';

import { redirect } from 'next/navigation';

import { staffCaller } from '../session';
import { STAFF_CALL_ERRORS, staffError, staffErrorOf, type StaffActionState } from '../staffCall';
import { staffReviewApi } from './api';
import { REVIEW_FORM_ERRORS } from './copy';
import { asFilter, parseReviewPage, reviewsHref } from './query';
import { MODERATION_NOTE_MAX_LENGTH, REVIEW_DECISIONS, type ReviewDecision } from './rules';

const field = (form: FormData, name: string): string => String(form.get(name) ?? '').trim();

/**
 * Publishes or rejects one review, as the pressed button says, then reloads the queue it came
 * from with what happened. The decided review leaves the waiting list, so the notice is the
 * page's, not the card's.
 */
export async function moderateReviewAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const id = field(form, 'reviewId');
  const decision = field(form, 'decision') as ReviewDecision;
  const note = field(form, 'note');
  if (!id || !REVIEW_DECISIONS.includes(decision)) {
    return staffError(REVIEW_FORM_ERRORS.invalid);
  }
  if (note.length > MODERATION_NOTE_MAX_LENGTH) {
    return staffError(
      REVIEW_FORM_ERRORS.noteTooLong.replace('{max}', String(MODERATION_NOTE_MAX_LENGTH)),
    );
  }
  const caller = await staffCaller();
  if (!caller) {
    return staffError(STAFF_CALL_ERRORS.signedOut);
  }
  const result = await staffReviewApi.moderate(caller, id, decision, note || null);
  if (!result.ok) {
    return staffError(staffErrorOf(result.status, result.message));
  }
  const query = {
    filter: asFilter(field(form, 'filter')),
    page: parseReviewPage(field(form, 'page')),
  };
  redirect(reviewsHref(query, decision));
}
