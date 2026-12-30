import { PICTURE_COPY } from '../media/copy';
import type { PictureFrame } from '../media/frames';
import { type ChosenPicture, savePicture } from '../media/picture';
import { sendPicture } from '../media/upload';
import { type StaffActionState, staffError } from './staffCall';

export type UploadTicketState =
  { status: 'ready'; signedUrl: string; objectPath: string } | { status: 'error'; message: string };

/** The API names files itself and only wants one filled in; a phone's own name can be too long. */
const UPLOAD_NAME = 'picture';

/**
 * Uploads an edited picture: the API hands out a one-time address, the browser sends the file
 * straight to storage, and the API records it. Stops at the first step that fails and says why.
 */
export const uploadPicture = async ({
  chosen,
  frame,
  requestTicket,
  record,
}: {
  chosen: ChosenPicture | null;
  frame: PictureFrame;
  requestTicket: (fileName: string, contentType: string) => Promise<UploadTicketState>;
  record: (objectPath: string) => Promise<StaffActionState>;
}): Promise<StaffActionState> => {
  if (!chosen) {
    return staffError(PICTURE_COPY.wrongType);
  }
  const file = await savePicture(chosen.picture, chosen.edit, frame).catch(() => null);
  if (!file) {
    return staffError(PICTURE_COPY.unreadable);
  }
  const ticket = await requestTicket(UPLOAD_NAME, file.type);
  if (ticket.status === 'error') {
    return staffError(ticket.message);
  }
  if (!(await sendPicture(ticket.signedUrl, file))) {
    return staffError(PICTURE_COPY.uploadFailed);
  }
  return record(ticket.objectPath);
};
