/** Search results show about this much of a description. */
export const META_DESCRIPTION_LENGTH = 160;

const ELLIPSIS = '…';
const WHITESPACE = /\s+/g;

/**
 * Text short enough for a search result, ended at a word. Cutting at a fixed length would split a
 * Bangla letter from its vowel sign.
 */
export const clipDescription = (text: string, max: number = META_DESCRIPTION_LENGTH): string => {
  const line = text.replace(WHITESPACE, ' ').trim();
  if (line.length <= max) {
    return line;
  }
  const room = line.slice(0, max);
  const lastSpace = room.lastIndexOf(' ');
  return `${lastSpace > 0 ? room.slice(0, lastSpace) : room.slice(0, -1)}${ELLIPSIS}`;
};
