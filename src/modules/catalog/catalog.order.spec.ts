import { categoryFamilyIds, inIdOrder } from './catalog.order';

const row = (id: string, parentId: string | null = null) => ({ id, slug: `${id}-slug`, parentId });

describe('categoryFamilyIds', () => {
  const TREE = [row('dairy'), row('doi', 'dairy'), row('mishti', 'doi'), row('dates')];

  it('returns the category and everything beneath it, however deep', () => {
    expect(categoryFamilyIds(TREE, 'dairy-slug')).toEqual(['dairy', 'doi', 'mishti']);
  });

  it('leaves out parents and siblings', () => {
    expect(categoryFamilyIds(TREE, 'doi-slug')).toEqual(['doi', 'mishti']);
    expect(categoryFamilyIds(TREE, 'dates-slug')).toEqual(['dates']);
  });

  it('finds children listed before their parent', () => {
    expect(categoryFamilyIds([...TREE].reverse(), 'dairy-slug')).toEqual([
      'dairy',
      'doi',
      'mishti',
    ]);
  });

  it('is empty for a slug no category has', () => {
    expect(categoryFamilyIds(TREE, 'nothing')).toEqual([]);
  });

  it('ends even if two categories were each other’s parent', () => {
    expect(categoryFamilyIds([row('a', 'b'), row('b', 'a')], 'a-slug')).toEqual(['a', 'b']);
  });
});

describe('inIdOrder', () => {
  it('puts rows back in the order asked for', () => {
    expect(inIdOrder(['b', 'c', 'a'], [{ id: 'a' }, { id: 'b' }, { id: 'c' }])).toEqual([
      { id: 'b' },
      { id: 'c' },
      { id: 'a' },
    ]);
  });

  it('drops an id with no row instead of leaving a hole', () => {
    expect(inIdOrder(['a', 'gone', 'b'], [{ id: 'b' }, { id: 'a' }])).toEqual([
      { id: 'a' },
      { id: 'b' },
    ]);
  });
});
