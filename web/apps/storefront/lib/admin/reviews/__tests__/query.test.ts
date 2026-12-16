import { describe, expect, it } from 'vitest';

import {
  asFilter,
  parseModerated,
  parseReviewPage,
  parseReviewQuery,
  REVIEW_PATHS,
  reviewsHref,
} from '../query';

describe('parseReviewQuery', () => {
  it('is the pending first page when nothing is given', () => {
    expect(parseReviewQuery(undefined)).toEqual({ filter: 'PENDING', page: 1 });
    expect(parseReviewQuery({})).toEqual({ filter: 'PENDING', page: 1 });
  });

  it('reads the filter and the page', () => {
    expect(parseReviewQuery({ status: 'ALL', page: '3' })).toEqual({ filter: 'ALL', page: 3 });
    expect(parseReviewQuery({ status: 'REJECTED' })).toEqual({ filter: 'REJECTED', page: 1 });
  });

  it.each(['BOGUS', 'published', ''])('falls back to PENDING for the status %j', (status) => {
    expect(parseReviewQuery({ status }).filter).toBe('PENDING');
  });

  it.each(['0', '1', '-2', 'abc', ''])('falls back to page 1 for %j', (page) => {
    expect(parseReviewQuery({ page }).page).toBe(1);
  });

  it('takes the first of a repeated parameter', () => {
    expect(parseReviewQuery({ status: ['PUBLISHED', 'ALL'], page: ['4', '5'] })).toEqual({
      filter: 'PUBLISHED',
      page: 4,
    });
  });
});

describe('asFilter and parseReviewPage', () => {
  it('know the four filters and nothing else', () => {
    expect(['PENDING', 'PUBLISHED', 'REJECTED', 'ALL'].map(asFilter)).toEqual([
      'PENDING',
      'PUBLISHED',
      'REJECTED',
      'ALL',
    ]);
    expect(asFilter('nope')).toBe('PENDING');
  });

  it('reads a page from text', () => {
    expect(parseReviewPage('2')).toBe(2);
    expect(parseReviewPage('x')).toBe(1);
  });
});

describe('parseModerated', () => {
  it('reads publish and reject', () => {
    expect(parseModerated({ moderated: 'publish' })).toBe('publish');
    expect(parseModerated({ moderated: 'reject' })).toBe('reject');
    expect(parseModerated({ moderated: ['reject', 'publish'] })).toBe('reject');
  });

  it.each([undefined, '', 'approve', 'PUBLISH'])('is null for %j', (moderated) => {
    expect(parseModerated({ moderated })).toBeNull();
  });

  it('is null without params', () => {
    expect(parseModerated(undefined)).toBeNull();
  });
});

describe('reviewsHref', () => {
  it('is the bare list for the default filter on page 1', () => {
    expect(reviewsHref({ filter: 'PENDING', page: 1 })).toBe('/admin/reviews');
  });

  it('adds the filter only when it is not the default', () => {
    expect(reviewsHref({ filter: 'ALL', page: 1 })).toBe('/admin/reviews?status=ALL');
  });

  it('adds the page only after the first', () => {
    expect(reviewsHref({ filter: 'PENDING', page: 2 })).toBe('/admin/reviews?page=2');
  });

  it('writes status, page and moderated in that order', () => {
    expect(reviewsHref({ filter: 'REJECTED', page: 3 }, 'publish')).toBe(
      '/admin/reviews?status=REJECTED&page=3&moderated=publish',
    );
  });

  it('carries a decision on its own', () => {
    expect(reviewsHref({ filter: 'PENDING', page: 1 }, 'reject')).toBe(
      '/admin/reviews?moderated=reject',
    );
  });
});

describe('paths', () => {
  it('names the review queue', () => {
    expect(REVIEW_PATHS).toEqual({ list: '/admin/reviews' });
  });
});
