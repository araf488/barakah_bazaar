import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { page, product } from '../../../test/fixtures';
import { renderWithIntl } from '../../../test/intl';

vi.mock('../../../lib/cart/actions', () => ({
  quickAddAction: vi.fn(),
  setQuantityAction: vi.fn(),
}));

const { NewArrivals } = await import('../NewArrivals');

const NOTHING_IN_CART = new Map();
const loaded = (...items: ReturnType<typeof product>[]) => ({
  ok: true as const,
  page: page(items),
});

describe('NewArrivals', () => {
  it('is titled for what it is, not "featured", and lists one card per product', () => {
    renderWithIntl(
      <NewArrivals
        result={loaded(product(), product({ id: 'p2', nameEn: 'Medjool Dates' }))}
        cartLines={NOTHING_IN_CART}
      />,
    );

    expect(screen.getByRole('heading', { level: 2, name: 'New arrivals' })).toBeInTheDocument();
    expect(screen.queryByText(/featured|handpicked/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('leads to every product', () => {
    renderWithIntl(<NewArrivals result={loaded(product())} cartLines={NOTHING_IN_CART} />);
    expect(screen.getByRole('link', { name: 'See all products' })).toHaveAttribute(
      'href',
      '/en/products',
    );
  });

  it('says so when products could not be loaded', () => {
    renderWithIntl(<NewArrivals result={{ ok: false }} cartLines={NOTHING_IN_CART} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Products could not be loaded right now. Please refresh the page in a moment.',
    );
  });

  it('says so when nothing is listed yet', () => {
    renderWithIntl(<NewArrivals result={loaded()} cartLines={NOTHING_IN_CART} />);
    expect(
      screen.getByText('No products are listed yet. Please check back soon.'),
    ).toBeInTheDocument();
  });
});
