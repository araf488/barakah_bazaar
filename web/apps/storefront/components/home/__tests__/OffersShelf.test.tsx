import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { announcedPromotion, product } from '../../../test/fixtures';
import { renderWithIntl } from '../../../test/intl';

vi.mock('../../../lib/cart/actions', () => ({
  quickAddAction: vi.fn(),
  setQuantityAction: vi.fn(),
}));

const { OffersShelf } = await import('../OffersShelf');

const CODES = ['ONE', 'TWO', 'THREE', 'FOUR'].map((code) => announcedPromotion({ code }));

describe('OffersShelf', () => {
  it('is left out when nothing is reduced and no code is running', () => {
    const { container } = renderWithIntl(
      <OffersShelf items={[]} promotions={[]} cartLines={new Map()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('shows reduced products and three codes, and leads to the rest', () => {
    renderWithIntl(<OffersShelf items={[product()]} promotions={CODES} cartLines={new Map()} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Offers' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Ajwa Dates' })).toBeInTheDocument();
    expect(screen.getByText('THREE')).toBeInTheDocument();
    expect(screen.queryByText('FOUR')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See all offers' })).toHaveAttribute(
      'href',
      '/en/offers',
    );
  });

  it('works with only codes, or only products', () => {
    const { unmount } = renderWithIntl(
      <OffersShelf items={[]} promotions={CODES} cartLines={new Map()} />,
    );
    expect(screen.queryByRole('heading', { name: 'Ajwa Dates' })).not.toBeInTheDocument();
    unmount();

    renderWithIntl(<OffersShelf items={[product()]} promotions={[]} cartLines={new Map()} />);
    expect(screen.queryByRole('heading', { name: 'Promo codes' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Ajwa Dates' })).toBeInTheDocument();
  });
});
