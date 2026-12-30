import { describe, expect, it } from 'vitest';

import { feedHref, overviewHref, parseFeed, parseRange, parseTab } from '../query';

const ACTOR = '7d3f3f0e-6f0a-4c53-9f0e-0c9a4b6f3a11';

describe('parseRange', () => {
  it.each(['today', '7d', '30d', '90d'])('reads %s', (range) => {
    expect(parseRange({ range })).toBe(range);
  });

  it.each([[undefined], [{}], [{ range: '' }], [{ range: '365d' }], [{ range: '7D' }]])(
    'gives 30 days for %o',
    (params) => {
      expect(parseRange(params)).toBe('30d');
    },
  );

  it('takes the first of a repeated parameter', () => {
    expect(parseRange({ range: ['7d', '90d'] })).toBe('7d');
  });
});

describe('parseTab', () => {
  it.each([
    'today',
    'queue',
    'stock',
    'sales',
    'profit',
    'products',
    'customers',
    'team',
    'activity',
  ])('reads %s', (tab) => {
    expect(parseTab({ tab })).toBe(tab);
  });

  it.each([[undefined], [{}], [{ tab: '' }], [{ tab: 'business' }], [{ tab: 'Sales' }]])(
    'opens the charts for %o',
    (params) => {
      expect(parseTab(params)).toBe('glance');
    },
  );

  it('takes the first of a repeated parameter', () => {
    expect(parseTab({ tab: ['sales', 'team'] })).toBe('sales');
  });
});

describe('overviewHref', () => {
  it.each([
    ['today', '/admin?range=today'],
    ['7d', '/admin?range=7d'],
    ['30d', '/admin'],
    ['90d', '/admin?range=90d'],
  ] as const)('links %s to %s', (range, href) => {
    expect(overviewHref({ range })).toBe(href);
  });

  it('names the tab, unless it is the one that opens by itself', () => {
    expect(overviewHref({ tab: 'glance' })).toBe('/admin');
    expect(overviewHref({ tab: 'today' })).toBe('/admin?tab=today');
    expect(overviewHref({ tab: 'sales' })).toBe('/admin?tab=sales');
    expect(overviewHref({ tab: 'team', range: '7d' })).toBe('/admin?tab=team&range=7d');
  });

  it('adds the feed’s filters and place, and leaves out what is absent', () => {
    const tab = 'activity';
    expect(overviewHref({ tab, feed: { kind: 'sign-in' } })).toBe(
      '/admin?tab=activity&kind=sign-in',
    );
    expect(
      overviewHref({
        tab,
        range: '7d',
        feed: { actorId: ACTOR, kind: 'orders', cursor: 'abc_-9' },
      }),
    ).toBe(`/admin?tab=activity&range=7d&staff=${ACTOR}&kind=orders&after=abc_-9`);
    expect(overviewHref({ tab, feed: { actorId: ACTOR, cursor: undefined } })).toBe(
      `/admin?tab=activity&staff=${ACTOR}`,
    );
  });

  it('leaves the feed out of every other tab’s address', () => {
    expect(overviewHref({ tab: 'sales', feed: { kind: 'orders' } })).toBe('/admin?tab=sales');
  });
});

describe('feedHref', () => {
  it('opens the page at the feed', () => {
    expect(feedHref('7d', { kind: 'stock' })).toBe(
      '/admin?tab=activity&range=7d&kind=stock#activity',
    );
    expect(feedHref('30d', {})).toBe('/admin?tab=activity#activity');
  });
});

describe('parseFeed', () => {
  it('reads back what overviewHref wrote', () => {
    const feed = { actorId: ACTOR, kind: 'sign-in', cursor: 'abc_-9' } as const;
    const params = new URL(overviewHref({ tab: 'activity', feed }), 'http://x').searchParams;
    expect(parseFeed(Object.fromEntries(params))).toEqual(feed);
  });

  it.each([
    ['nothing', undefined],
    ['the empty choices a form sends', { staff: '', kind: '', after: '' }],
    ['a person who is no id', { staff: 'rahim' }],
    ['a kind there is none of', { kind: 'everything' }],
    ['a place in the wrong shape', { after: 'a b' }],
    ['a place that is too long', { after: 'a'.repeat(201) }],
  ])('leaves out %s', (_case, params) => {
    expect(parseFeed(params)).toEqual({});
  });

  it('takes the first of a repeated parameter', () => {
    expect(parseFeed({ kind: ['orders', 'stock'] })).toEqual({ kind: 'orders' });
  });
});
