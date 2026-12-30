'use client';

import { useId, useState, useTransition } from 'react';

import {
  removeCategoryImageAction,
  requestCategoryUploadAction,
  setCategoryImageAction,
} from '../../../lib/admin/catalog/actions';
import type { AdminCategory } from '../../../lib/admin/catalog/api';
import { CATEGORY_PICTURE_COPY as COPY } from '../../../lib/admin/catalog/copy';
import { uploadPicture } from '../../../lib/admin/pictureUpload';
import { IDLE, type StaffActionState } from '../../../lib/admin/staffCall';
import { PICTURE_FRAMES } from '../../../lib/media/frames';
import type { ChosenPicture } from '../../../lib/media/picture';
import { PicturePicker } from '../../media/PicturePicker';
import { DANGER_BUTTON, QUIET_BUTTON } from '../fields';
import { StaffNotice } from '../StaffNotice';

type Step = 'upload' | 'remove';

/** Removing asks a second time, since the file is deleted for good. */
function RemovePicture({
  name,
  disabled,
  removing,
  onRemove,
}: {
  name: string;
  disabled: boolean;
  removing: boolean;
  onRemove: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const question = COPY.removeConfirm.replace('{name}', name);

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        disabled={disabled}
        className={DANGER_BUTTON}
      >
        {removing ? COPY.removing : COPY.remove}
      </button>
    );
  }
  return (
    <div
      role="group"
      aria-label={question}
      className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-3"
    >
      <p className="text-sm text-red-900">{question}</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setConfirming(false);
            onRemove();
          }}
          disabled={disabled}
          className={DANGER_BUTTON}
        >
          {COPY.removeYes}
        </button>
        <button type="button" onClick={() => setConfirming(false)} className={QUIET_BUTTON}>
          {COPY.keep}
        </button>
      </div>
    </div>
  );
}

/** A category's one picture: shown, added or replaced after editing, or removed. */
export function CategoryPicture({ category }: { category: AdminCategory }) {
  const [state, setState] = useState<StaffActionState>(IDLE);
  const [step, setStep] = useState<Step>('upload');
  const [pending, startTransition] = useTransition();
  const [attempt, setAttempt] = useState(0);
  const [chosen, setChosen] = useState<ChosenPicture | null>(null);
  const titleId = useId();

  const run = (next: Step, call: () => Promise<StaffActionState>) => {
    setStep(next);
    setState(IDLE);
    startTransition(async () => {
      const answer = await call();
      // Wrapped again, so that the notice waits for the refreshed picture (see ImagesPanel).
      startTransition(() => {
        setState(answer);
        if (answer.status === 'done' && next === 'upload') {
          setChosen(null);
          setAttempt((count) => count + 1);
        }
      });
    });
  };

  const upload = () =>
    run('upload', () =>
      uploadPicture({
        chosen,
        frame: PICTURE_FRAMES.category,
        requestTicket: (fileName, type) => requestCategoryUploadAction(category.id, fileName, type),
        record: (objectPath) => setCategoryImageAction(category.id, objectPath),
      }),
    );
  const uploadLabel = category.imageUrl ? COPY.replace : COPY.add;

  return (
    <section aria-labelledby={titleId} className="space-y-3 border-t border-border pt-4">
      <div>
        <h3 id={titleId} className="text-sm font-semibold text-ink">
          {COPY.title}
        </h3>
        <p className="mt-1 text-xs text-subtle">{COPY.intro}</p>
      </div>
      {category.imageUrl ? (
        <div className="flex flex-wrap items-center gap-3">
          <img
            src={category.imageUrl}
            alt={COPY.current.replace('{name}', category.nameEn)}
            width={96}
            height={96}
            loading="lazy"
            className="size-24 rounded-lg bg-warm object-cover"
          />
          <RemovePicture
            name={category.nameEn}
            disabled={pending}
            removing={pending && step === 'remove'}
            onRemove={() => run('remove', () => removeCategoryImageAction(category.id))}
          />
        </div>
      ) : (
        <p className="text-sm text-subtle">{COPY.none}</p>
      )}
      <form
        key={attempt}
        onSubmit={(event) => {
          event.preventDefault();
          upload();
        }}
        noValidate
        className="space-y-3"
      >
        <PicturePicker
          frame={PICTURE_FRAMES.category}
          chosen={chosen}
          disabled={pending}
          onChange={setChosen}
        />
        <button
          type="submit"
          disabled={pending}
          className="inline-flex min-h-11 items-center rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-light disabled:opacity-50"
        >
          {pending && step === 'upload' ? COPY.uploading : uploadLabel}
        </button>
      </form>
      <StaffNotice state={state} done={step === 'remove' ? COPY.removed : COPY.saved} />
    </section>
  );
}
