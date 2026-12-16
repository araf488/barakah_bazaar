'use client';

import {
  type FormEvent,
  startTransition,
  useActionState,
  useId,
  useState,
  useTransition,
} from 'react';

import {
  imageAction,
  registerImageAction,
  requestUploadAction,
} from '../../../lib/admin/catalog/actions';
import type { AdminProductImage } from '../../../lib/admin/catalog/api';
import { CATALOG_FORM_ERRORS, IMAGE_COPY } from '../../../lib/admin/catalog/copy';
import { ALT_TEXT_MAX_LENGTH, IMAGE_TYPES } from '../../../lib/admin/catalog/rules';
import { IDLE, type StaffActionState, staffError } from '../../../lib/admin/staffCall';
import { DANGER_BUTTON, QUIET_BUTTON } from '../fields';
import { StaffNotice } from '../StaffNotice';

/**
 * Sends the form with the pressed button, which names what to do with the picture, and without
 * React's reset, so a refused description keeps what was typed.
 */
const submitWithButton = (
  event: FormEvent<HTMLFormElement>,
  dispatch: (form: FormData) => void,
) => {
  event.preventDefault();
  const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
  startTransition(() => dispatch(data));
};

/** One picture: its description, made the main one, or removed after a second press. */
function ImageItem({ image }: { image: AdminProductImage }) {
  const [state, action, pending] = useActionState(imageAction, IDLE);
  const [confirming, setConfirming] = useState(false);
  const id = useId();

  return (
    <li className="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-[6rem_minmax(0,1fr)]">
      <img
        src={image.url}
        alt={image.altText ?? ''}
        width={96}
        height={96}
        loading="lazy"
        className="size-24 rounded-lg bg-warm object-cover"
      />
      <form
        action={action}
        onSubmit={(event) => {
          setConfirming(false);
          submitWithButton(event, action);
        }}
        noValidate
        className="min-w-0 space-y-2"
      >
        <input type="hidden" name="imageId" value={image.id} />
        {image.isPrimary ? (
          <span className="inline-flex rounded-full bg-green-50 px-2.5 py-0.5 text-xs font-semibold text-green-800">
            {IMAGE_COPY.primary}
          </span>
        ) : null}
        <div>
          <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-ink">
            {IMAGE_COPY.altText}
          </label>
          <input
            id={id}
            name="altText"
            defaultValue={image.altText ?? ''}
            maxLength={ALT_TEXT_MAX_LENGTH}
            className="min-h-11 w-full rounded-xl border border-border bg-white px-4 text-base text-ink focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/30"
          />
        </div>
        {confirming ? (
          <div
            role="group"
            aria-label={IMAGE_COPY.removeConfirm}
            className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-3"
          >
            <p className="text-sm text-red-900">{IMAGE_COPY.removeConfirm}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                name="intent"
                value="delete"
                disabled={pending}
                className={DANGER_BUTTON}
              >
                {IMAGE_COPY.removeYes}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className={QUIET_BUTTON}>
                {IMAGE_COPY.keep}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              name="intent"
              value="alt"
              disabled={pending}
              className={QUIET_BUTTON}
            >
              {IMAGE_COPY.saveAlt}
            </button>
            {image.isPrimary ? null : (
              <button
                type="submit"
                name="intent"
                value="primary"
                disabled={pending}
                className={QUIET_BUTTON}
              >
                {IMAGE_COPY.makePrimary}
              </button>
            )}
            <button
              type="button"
              onClick={() => setConfirming(true)}
              disabled={pending}
              className={DANGER_BUTTON}
            >
              {IMAGE_COPY.remove}
            </button>
          </div>
        )}
        <StaffNotice state={state} done={IMAGE_COPY.saved} />
      </form>
    </li>
  );
}

/**
 * Adds a picture: the API hands out a one-time upload address, the browser sends the file
 * straight to storage, and the API records it. The first picture becomes the main one.
 */
function ImageUploader({ productId, first }: { productId: string; first: boolean }) {
  const [state, setState] = useState<StaffActionState>(IDLE);
  const [pending, startTransition] = useTransition();
  const [attempt, setAttempt] = useState(0);
  const id = useId();

  const upload = (form: FormData) =>
    startTransition(async () => {
      const file = form.get('file');
      const altText = String(form.get('altText') ?? '');
      if (!(file instanceof File) || !(IMAGE_TYPES as readonly string[]).includes(file.type)) {
        setState(staffError(CATALOG_FORM_ERRORS.imageType));
        return;
      }
      const ticket = await requestUploadAction(productId, file.name, file.type);
      if (ticket.status === 'error') {
        setState(staffError(ticket.message));
        return;
      }
      const sent = await fetch(ticket.signedUrl, {
        method: 'PUT',
        body: file,
        headers: { 'Content-Type': file.type },
      }).catch(() => null);
      if (!sent?.ok) {
        setState(staffError(CATALOG_FORM_ERRORS.uploadFailed));
        return;
      }
      const recorded = await registerImageAction(productId, ticket.objectPath, altText, first);
      // An update after an await leaves the transition unless wrapped again; without this the
      // "Picture added." notice showed before the refreshed list held the picture.
      startTransition(() => {
        setState(recorded);
        if (recorded.status === 'done') {
          setAttempt((count) => count + 1);
        }
      });
    });

  return (
    <form
      key={attempt}
      onSubmit={(event) => {
        event.preventDefault();
        upload(new FormData(event.currentTarget));
      }}
      noValidate
      className="space-y-3"
    >
      <div>
        <label htmlFor={`${id}-file`} className="mb-1.5 block text-sm font-semibold text-ink">
          {IMAGE_COPY.file}
        </label>
        <input
          id={`${id}-file`}
          name="file"
          type="file"
          accept={IMAGE_TYPES.join(',')}
          className="block min-h-11 w-full rounded-xl border border-border bg-white px-3 py-2 text-sm text-ink file:mr-3 file:rounded-lg file:border-0 file:bg-warm file:px-3 file:py-2 file:font-semibold file:text-ink"
        />
      </div>
      <div>
        <label htmlFor={`${id}-alt`} className="mb-1.5 block text-sm font-semibold text-ink">
          {IMAGE_COPY.altText}
        </label>
        <input
          id={`${id}-alt`}
          name="altText"
          maxLength={ALT_TEXT_MAX_LENGTH}
          className="min-h-11 w-full rounded-xl border border-border bg-white px-4 text-base text-ink focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/30"
        />
      </div>
      <StaffNotice state={state} done={IMAGE_COPY.uploaded} />
      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-11 items-center rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-light disabled:opacity-50"
      >
        {pending ? IMAGE_COPY.uploading : IMAGE_COPY.upload}
      </button>
    </form>
  );
}

export function ImagesPanel({
  productId,
  images,
}: {
  productId: string;
  images: AdminProductImage[];
}) {
  return (
    <section
      aria-labelledby="images-title"
      className="space-y-4 rounded-2xl border border-border bg-white p-5"
    >
      <div>
        <h2 id="images-title" className="font-display text-xl font-semibold text-ink">
          {IMAGE_COPY.title}
        </h2>
        <p className="mt-1 text-sm text-subtle">{IMAGE_COPY.intro}</p>
      </div>
      {images.length > 0 ? (
        <ul className="space-y-3">
          {images.map((image) => (
            <ImageItem key={image.id} image={image} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-subtle">{IMAGE_COPY.none}</p>
      )}
      <div className="border-t border-border pt-4">
        <ImageUploader productId={productId} first={images.length === 0} />
      </div>
    </section>
  );
}
