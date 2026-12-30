import { describe, expect, it } from 'vitest';

import { clipDescription } from '../clip';

describe('clipDescription', () => {
  it('leaves a short text as it is, on one line', () => {
    expect(clipDescription(' Soft dates\nfrom  Madinah. ')).toBe('Soft dates from Madinah.');
  });

  it('keeps a text of exactly the limit whole', () => {
    expect(clipDescription('a'.repeat(160))).toBe('a'.repeat(160));
  });

  it('ends a long text at a word, within the limit', () => {
    expect(clipDescription('Soft Ajwa dates from Madinah', 14)).toBe('Soft Ajwa…');
  });

  it('never leaves a Bangla letter without its vowel sign', () => {
    expect(clipDescription('মদিনার নরম আজওয়া খেজুর', 13)).toBe('মদিনার নরম…');
  });

  it('cuts one endless word rather than returning nothing', () => {
    const clipped = clipDescription('a'.repeat(300));
    expect(clipped).toBe(`${'a'.repeat(159)}…`);
    expect(clipped).toHaveLength(160);
  });
});
