import { isUUID } from 'class-validator';
import { ActivitySource, ActivitySources } from './team.constants';

/** A row's place in the feed. Time alone is not enough: rows can share a millisecond. */
export interface ActivityPosition {
  readonly at: Date;
  readonly source: ActivitySource;
  readonly id: string;
}

const SEPARATOR = '|';
const PARTS = 3;

export const encodeCursor = ({ at, source, id }: ActivityPosition): string =>
  Buffer.from([at.toISOString(), source, id].join(SEPARATOR)).toString('base64url');

/** The place a cursor names, or `null` for one `encodeCursor` could not have written. */
export const decodeCursor = (cursor: string): ActivityPosition | null => {
  const parts = Buffer.from(cursor, 'base64url').toString('utf8').split(SEPARATOR);
  const [time, name, id] = parts;
  const at = new Date(time);
  const source = ActivitySources.find((known) => known === name);

  return parts.length === PARTS && !Number.isNaN(at.getTime()) && source && isUUID(id)
    ? { at, source, id }
    : null;
};
