import { describe, expect, it } from 'vitest';

import { slugify } from '../rules';

describe('slugify', () => {
  it.each([
    ['Ajwa Dates 500g', 'ajwa-dates-500g'],
    ['  --Hello,   World!!  ', 'hello-world'],
    ['A & B', 'a-b'],
    ['Café Crème', 'cafe-creme'],
    ['already-a-slug', 'already-a-slug'],
    ['Pack 2__x', 'pack-2-x'],
  ])('turns %j into %j', (name, slug) => {
    expect(slugify(name)).toBe(slug);
  });

  it('gives an empty slug for a name with no English letters or digits', () => {
    expect(slugify('খেজুর')).toBe('');
    expect(slugify('   ')).toBe('');
    expect(slugify('')).toBe('');
  });

  it('keeps at most 140 characters', () => {
    expect(slugify('a'.repeat(200))).toBe('a'.repeat(140));
  });

  it('does not leave a hyphen at the cut', () => {
    expect(slugify(`${'a'.repeat(139)} bbb`)).toBe('a'.repeat(139));
  });
});
