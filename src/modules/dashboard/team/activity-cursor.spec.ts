import { decodeCursor, encodeCursor } from './activity-cursor';

const POSITION = {
  at: new Date('2026-12-28T02:30:00.123Z'),
  source: 'order',
  id: '7d3f3f0e-6f0a-4c53-9f0e-0c9a4b6f3a11',
} as const;

const encoded = (text: string): string => Buffer.from(text).toString('base64url');

describe('activity cursor', () => {
  it('gives back the place it was made from, to the millisecond', () => {
    expect(decodeCursor(encodeCursor(POSITION))).toEqual(POSITION);
  });

  it('is safe to put in a URL as it is', () => {
    expect(encodeCursor(POSITION)).toMatch(/^[\w-]+$/);
  });

  it.each([
    ['nothing', ''],
    ['text that is no cursor', 'not-a-cursor'],
    ['a time that is none', encoded(`yesterday|order|${POSITION.id}`)],
    ['a table there is none of', encoded(`2026-12-28T02:30:00.123Z|users|${POSITION.id}`)],
    ['an id that is none', encoded('2026-12-28T02:30:00.123Z|order|1 OR 1=1')],
    ['a missing part', encoded('2026-12-28T02:30:00.123Z|order')],
    ['a part too many', encoded(`2026-12-28T02:30:00.123Z|order|${POSITION.id}|x`)],
  ])('refuses %s', (_case, cursor) => {
    expect(decodeCursor(cursor)).toBeNull();
  });
});
