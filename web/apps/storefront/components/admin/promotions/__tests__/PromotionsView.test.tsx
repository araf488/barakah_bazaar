import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PromotionsView } from '../PromotionsView';
import { NOW, promotion, promotionPage } from './fixtures';

const view = (result: Parameters<typeof PromotionsView>[0]['result'], page = 1) =>
  render(<PromotionsView page={page} result={result} now={NOW} />);

describe('PromotionsView', () => {
  it('lists each code with its terms, window, limits and state', () => {
    view(
      promotionPage([
        promotion({
          maxDiscountPoysha: 20000,
          minSubtotalPoysha: 100000,
          endsAt: '2026-12-31T17:00:00.000Z',
          usageLimit: 500,
          perCustomerLimit: 1,
        }),
      ]),
    );

    const row = screen.getByRole('link', { name: /EID25/ });
    expect(row).toHaveAttribute('href', '/admin/promotions/pr1');
    expect(within(row).getByText('Eid sale')).toBeInTheDocument();
    expect(
      within(row).getByText('25% off, up to ৳200.00, on baskets of ৳1,000.00 or more'),
    ).toBeInTheDocument();
    expect(
      within(row).getByText('1 Dec 2026, 9:00 am to 31 Dec 2026, 11:00 pm'),
    ).toBeInTheDocument();
    expect(within(row).getByText('Limited to 500 uses · 1 per customer')).toBeInTheDocument();
    expect(within(row).getByText('Running')).toBeInTheDocument();
  });

  it('shows no limits line when there are none, and an open end', () => {
    view(promotionPage([promotion({ type: 'FREE_DELIVERY', value: 0 })]));

    const row = screen.getByRole('link', { name: /EID25/ });
    expect(within(row).getByText('Free delivery')).toBeInTheDocument();
    expect(within(row).getByText('From 1 Dec 2026, 9:00 am, no end date')).toBeInTheDocument();
    expect(within(row).queryByText(/Limited to|per customer/)).toBeNull();
  });

  it('works each code out against now: scheduled, ended and switched off', () => {
    view(
      promotionPage([
        promotion({ id: 'a', code: 'SOON', startsAt: '2026-12-25T00:00:00.000Z' }),
        promotion({ id: 'b', code: 'OLD', endsAt: '2026-12-10T00:00:00.000Z' }),
        promotion({ id: 'c', code: 'PAUSED', isActive: false, isPublic: true }),
      ]),
    );

    const paused = within(screen.getByRole('link', { name: /PAUSED/ }));
    expect(paused.getByText('Shown on the shop')).toBeVisible();
    expect(screen.getAllByText('Shown on the shop')).toHaveLength(1);
    expect(within(screen.getByRole('link', { name: /SOON/ })).getByText('Scheduled')).toBeVisible();
    expect(within(screen.getByRole('link', { name: /OLD/ })).getByText('Ended')).toBeVisible();
    expect(
      within(screen.getByRole('link', { name: /PAUSED/ })).getByText('Switched off'),
    ).toBeVisible();
  });

  it('counts one code in the singular and several in the plural', () => {
    const { unmount } = view(promotionPage());
    expect(screen.getByText('1 promo code')).toBeInTheDocument();
    unmount();

    view(promotionPage([promotion(), promotion({ id: 'pr2', code: 'FREESHIP' })]));
    expect(screen.getByText('2 promo codes')).toBeInTheDocument();
  });

  it('links to a new promo code', () => {
    view(promotionPage());

    expect(screen.getByRole('link', { name: 'New promo code' })).toHaveAttribute(
      'href',
      '/admin/promotions/new',
    );
  });

  it('says there are no codes yet', () => {
    view(promotionPage([]));

    expect(
      screen.getByText('No promo codes yet. Create one to offer a discount at checkout.'),
    ).toBeInTheDocument();
    expect(screen.getByText('0 promo codes')).toBeInTheDocument();
  });

  it('shows an alert with a retry link to the same page, and no count, when it cannot load', () => {
    view({ ok: false, status: 503 }, 3);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('The promo codes could not be loaded. Try again in a moment.');
    expect(within(alert).getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/admin/promotions?page=3',
    );
    expect(screen.queryByText(/^\d+ promo codes?$/)).toBeNull();
  });

  it('shows no pagination for a single page', () => {
    view(promotionPage([promotion()], { total: 50, pageSize: 50 }));

    expect(screen.queryByText(/^Page \d+ of/)).toBeNull();
  });

  it('pages with previous and next links', () => {
    view(promotionPage([promotion()], { total: 120, page: 2 }));

    const nav = screen.getByRole('navigation', { name: 'Page 2 of 3' });
    expect(within(nav).getByText('Page 2 of 3')).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Previous' })).toHaveAttribute(
      'href',
      '/admin/promotions',
    );
    expect(within(nav).getByRole('link', { name: 'Next' })).toHaveAttribute(
      'href',
      '/admin/promotions?page=3',
    );
  });

  it('offers no previous link on page 1 and no next link on the last page', () => {
    const { unmount } = view(promotionPage([promotion()], { total: 120, page: 1 }));
    expect(screen.queryByRole('link', { name: 'Previous' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Next' })).toBeInTheDocument();
    unmount();

    view(promotionPage([promotion()], { total: 120, page: 3 }));
    expect(screen.queryByRole('link', { name: 'Next' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Previous' })).toHaveAttribute(
      'href',
      '/admin/promotions?page=2',
    );
  });
});
