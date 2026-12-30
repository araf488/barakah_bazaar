'use client';

import { type ChangeEvent, useId, useRef, useState } from 'react';

import { PICTURE_COPY } from '../../lib/media/copy';
import { isPictureType, PICTURE_TYPES, type PictureFrame } from '../../lib/media/frames';
import { type PictureEdit, UNEDITED } from '../../lib/media/geometry';
import { type OpenedPicture, openPicture } from '../../lib/media/picture';
import { PictureEditor } from './PictureEditor';

/** A chosen picture and what has been done to it so far. `savePicture` turns it into a file. */
export interface ChosenPicture {
  picture: OpenedPicture;
  edit: PictureEdit;
}

/**
 * Chooses a picture file and edits it, for any form that uploads one. The form keeps the choice,
 * and gives the `frame` that fits where the picture will be shown.
 */
export function PicturePicker({
  frame,
  chosen,
  disabled = false,
  onChange,
}: {
  frame: PictureFrame;
  chosen: ChosenPicture | null;
  disabled?: boolean;
  onChange: (chosen: ChosenPicture | null) => void;
}) {
  const id = useId();
  const [note, setNote] = useState<'opening' | 'wrongType' | 'unreadable' | null>(null);
  const latest = useRef(0);

  const open = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const turn = ++latest.current;
    onChange(null);
    if (!file || !isPictureType(file.type)) {
      setNote(file ? 'wrongType' : null);
      return;
    }
    setNote('opening');
    const picture = await openPicture(file).catch(() => null);
    // Another file was chosen while this one was opening.
    if (turn !== latest.current) {
      return;
    }
    setNote(picture ? null : 'unreadable');
    onChange(picture && { picture, edit: UNEDITED });
  };

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-ink">
          {PICTURE_COPY.file}
        </label>
        <input
          id={id}
          type="file"
          accept={PICTURE_TYPES.join(',')}
          disabled={disabled}
          aria-describedby={`${id}-hint`}
          onChange={(event) => void open(event)}
          className="block min-h-11 w-full rounded-xl border border-border bg-white px-3 py-2 text-sm text-ink file:mr-3 file:rounded-lg file:border-0 file:bg-warm file:px-3 file:py-2 file:font-semibold file:text-ink"
        />
        <p id={`${id}-hint`} className="mt-1 text-xs text-subtle">
          {PICTURE_COPY.fileHint}
        </p>
      </div>
      {note === 'opening' ? (
        <p role="status" className="text-sm text-subtle">
          {PICTURE_COPY.opening}
        </p>
      ) : null}
      {note === 'wrongType' || note === 'unreadable' ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {PICTURE_COPY[note]}
        </p>
      ) : null}
      {chosen ? (
        <PictureEditor
          picture={chosen.picture}
          edit={chosen.edit}
          frame={frame}
          disabled={disabled}
          onChange={(edit) => onChange({ ...chosen, edit })}
        />
      ) : null}
    </div>
  );
}
