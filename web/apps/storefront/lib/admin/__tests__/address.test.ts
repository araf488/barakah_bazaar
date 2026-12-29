import { describe, expect, it } from 'vitest';

import { first, hrefOf, pageOf } from '../address';

describe('a list’s address', () => {
  it('leaves out page one and every filter that is empty', () => {
    expect(hrefOf('/admin/staff', 1, { q: '', role: undefined })).toBe('/admin/staff');
    expect(hrefOf('/admin/staff', 2, { q: 'a b', role: '' })).toBe('/admin/staff?q=a+b&page=2');
  });

  it('reads the first of a repeated value, without the spaces around it', () => {
    expect(first([' a ', 'b'])).toBe('a');
    expect(first(undefined)).toBe('');
  });

  it.each([
    ['3', 3],
    ['0', 1],
    ['-2', 1],
    ['two', 1],
    [undefined, 1],
  ])('reads page %s as %i', (page, expected) => {
    expect(pageOf({ page })).toBe(expected);
  });
});
