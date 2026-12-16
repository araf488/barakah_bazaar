import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { ReviewDecision } from '../../../../lib/admin/reviews/rules';
import { review, reviewPage } from './fixtures';

vi.mock('../../../../lib/admin/reviews/actions', () => ({ moderateReviewAction: vi.fn() }));

const { ReviewsView } = await import('../ReviewsView');

const view = (
  result: Parameters<typeof ReviewsView>[0]['result'],
  query: Parameters<typeof ReviewsView>[0]['query'] = { filter: 'PENDING', page: 1 },
  moderated: ReviewDecision | null = null,
) => render(<ReviewsView query={query} result={result} moderated={moderated} />);

describe('ReviewsView', () => {
  it('shows each review with its product, stars, words and status', () => {
    view(reviewPage());

    const card = screen.getByRole('article', { name: 'Ajwa Dates' });
    expect(within(card).getByText('4 out of 5')).toBeInTheDocument();
    expect(within(card).getByText('Very sweet')).toBeInTheDocument();
    expect(within(card).getByText('Fresh and soft.')).toBeInTheDocument();
    expect(within(card).getByText('Waiting')).toBeInTheDocument();
    expect(within(card).getByText('Written 10 Dec, 11:30 am')).toBeInTheDocument();
  });

  it('links the product in the catalog and in the shop', () => {
    view(reviewPage());

    expect(screen.getByRole('link', { name: 'Open in catalog' })).toHaveAttribute(
      'href',
      '/admin/catalog/p1',
    );
    const shop = screen.getByRole('link', { name: 'View in shop' });
    expect(shop).toHaveAttribute('href', '/en/p/ajwa-dates');
    expect(shop).toHaveAttribute('target', '_blank');
    expect(shop).toHaveAttribute('rel', 'noopener');
  });

  it('says a stars-only review has no words', () => {
    view(reviewPage([review({ title: null, body: null })]));

    expect(screen.getByText('Stars only, no written review.')).toBeInTheDocument();
  });

  it('gives a waiting review the note field and the two decisions', () => {
    view(reviewPage());

    expect(screen.getByLabelText('Internal note (optional)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument();
  });

  it('shows a decided review’s decision date and note instead of buttons', () => {
    view(
      reviewPage([
        review({
          status: 'PUBLISHED',
          moderatedBy: 's1',
          moderatedAt: '2026-12-11T05:30:00.000Z',
          moderationNote: 'Genuine buyer',
        }),
      ]),
      { filter: 'PUBLISHED', page: 1 },
    );

    expect(screen.getByText('Published 11 Dec, 11:30 am')).toBeInTheDocument();
    expect(screen.getByText('Genuine buyer')).toBeInTheDocument();
    expect(screen.getByText(/^Note:/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull();
    expect(screen.queryByLabelText('Internal note (optional)')).toBeNull();
  });

  it('shows a rejected review without a note as just its decision', () => {
    view(
      reviewPage([
        review({ status: 'REJECTED', moderatedBy: 's1', moderatedAt: '2026-12-11T05:30:00.000Z' }),
      ]),
      { filter: 'REJECTED', page: 1 },
    );

    expect(screen.getByText('Rejected 11 Dec, 11:30 am')).toBeInTheDocument();
    expect(screen.queryByText(/^Note:/)).toBeNull();
  });

  it('counts one review in the singular and several in the plural', () => {
    const { unmount } = view(reviewPage());
    expect(screen.getByText('1 review')).toBeInTheDocument();
    unmount();

    view(reviewPage([review(), review({ id: 'r2' })]));
    expect(screen.getByText('2 reviews')).toBeInTheDocument();
  });

  it('filters with links that go back to page 1, marking the current one', () => {
    view(reviewPage(), { filter: 'PUBLISHED', page: 3 });

    const filter = within(screen.getByRole('navigation', { name: 'Show reviews' }));
    expect(filter.getByRole('link', { name: 'Waiting' })).toHaveAttribute('href', '/admin/reviews');
    expect(filter.getByRole('link', { name: 'Published' })).toHaveAttribute(
      'href',
      '/admin/reviews?status=PUBLISHED',
    );
    expect(filter.getByRole('link', { name: 'Rejected' })).toHaveAttribute(
      'href',
      '/admin/reviews?status=REJECTED',
    );
    expect(filter.getByRole('link', { name: 'All' })).toHaveAttribute(
      'href',
      '/admin/reviews?status=ALL',
    );
    expect(filter.getByRole('link', { name: 'Published' })).toHaveAttribute('aria-current', 'page');
    expect(filter.getByRole('link', { name: 'Waiting' })).not.toHaveAttribute('aria-current');
  });

  it.each([
    ['publish', 'Review published. It now shows on the product page and counts in its rating.'],
    ['reject', 'Review rejected. The customer’s words stay hidden from the shop.'],
  ] as const)('announces a %s decision in the status region', (decision, text) => {
    view(reviewPage(), { filter: 'PENDING', page: 1 }, decision);

    expect(screen.getByRole('status')).toHaveTextContent(text);
  });

  it('keeps the status region empty without a decision', () => {
    view(reviewPage());

    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it.each([
    ['PENDING', 'Nothing waiting. Every review has been decided.'],
    ['PUBLISHED', 'No published reviews yet.'],
    ['REJECTED', 'No rejected reviews.'],
    ['ALL', 'No reviews yet.'],
  ] as const)('says so when the %s filter is empty', (filter, text) => {
    view(reviewPage([]), { filter, page: 1 });

    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Go to the first page' })).toBeNull();
  });

  it('offers the first page when a later page is empty', () => {
    view(reviewPage([]), { filter: 'ALL', page: 2 });

    expect(screen.getByRole('link', { name: 'Go to the first page' })).toHaveAttribute(
      'href',
      '/admin/reviews?status=ALL',
    );
  });

  it('shows an alert with a retry link to the same queue, and no count, when it cannot load', () => {
    view({ ok: false, status: 503 }, { filter: 'REJECTED', page: 2 });

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('The reviews could not be loaded. Try again in a moment.');
    expect(within(alert).getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/admin/reviews?status=REJECTED&page=2',
    );
    expect(screen.queryByText(/^\d+ reviews?$/)).toBeNull();
  });

  it('shows no pagination for a single page', () => {
    view(reviewPage([review()], { total: 20, pageSize: 20 }));

    expect(screen.queryByText(/^Page \d+ of/)).toBeNull();
  });

  it('pages with previous and next links that keep the filter', () => {
    view(reviewPage([review()], { total: 50, page: 2 }), { filter: 'ALL', page: 2 });

    const nav = screen.getByRole('navigation', { name: 'Page 2 of 3' });
    expect(within(nav).getByText('Page 2 of 3')).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Previous' })).toHaveAttribute(
      'href',
      '/admin/reviews?status=ALL',
    );
    expect(within(nav).getByRole('link', { name: 'Next' })).toHaveAttribute(
      'href',
      '/admin/reviews?status=ALL&page=3',
    );
  });

  it('offers no previous link on page 1 and no next link on the last page', () => {
    const { unmount } = view(reviewPage([review()], { total: 50 }), { filter: 'PENDING', page: 1 });
    expect(screen.queryByRole('link', { name: 'Previous' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Next' })).toHaveAttribute(
      'href',
      '/admin/reviews?page=2',
    );
    unmount();

    view(reviewPage([review()], { total: 50, page: 3 }), { filter: 'PENDING', page: 3 });
    expect(screen.queryByRole('link', { name: 'Next' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Previous' })).toHaveAttribute(
      'href',
      '/admin/reviews?page=2',
    );
  });
});
