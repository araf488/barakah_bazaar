import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { category, product } from '../../../test/fixtures';
import { renderWithIntl } from '../../../test/intl';

vi.mock('../../../lib/cart/actions', () => ({
  quickAddAction: vi.fn(),
  setQuantityAction: vi.fn(),
}));

const { CategoryShelf } = await import('../CategoryShelf');

const SHELF = {
  category: category(),
  items: [product(), product({ id: 'p2', slug: 'medjool', nameEn: 'Medjool Dates' })],
};

describe('CategoryShelf', () => {
  it('is a section named after its category, with one card per product', () => {
    renderWithIntl(<CategoryShelf shelf={SHELF} cartLines={new Map()} />);
    const shelf = within(screen.getByRole('region', { name: 'Dates' }));

    expect(shelf.getByRole('heading', { level: 2, name: 'Dates' })).toBeInTheDocument();
    expect(shelf.getAllByRole('listitem')).toHaveLength(2);
    expect(shelf.getByRole('heading', { level: 3, name: 'Medjool Dates' })).toBeInTheDocument();
  });

  it.each([
    ['en' as const, 'See all Dates', '/en/c/dates'],
    ['bn' as const, 'খেজুর: সব দেখুন', '/bn/c/dates'],
  ])('leads to everything in the category (%s)', (locale, name, href) => {
    renderWithIntl(<CategoryShelf shelf={SHELF} cartLines={new Map()} />, locale);
    expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
  });

  it('shows what is already in the cart on its card', () => {
    const line = {
      key: 'v1',
      slug: 'medjool',
      nameEn: 'Medjool Dates',
      nameBn: '',
      variantLabel: '500g',
      imageUrl: null,
      quantity: 3,
      unitPricePoysha: 1,
      lineTotalPoysha: 3,
      priceChanged: false,
      onlyLeft: null,
      unavailable: false,
    };
    renderWithIntl(<CategoryShelf shelf={SHELF} cartLines={new Map([['medjool', [line]]])} />);

    expect(screen.getByRole('button', { name: 'One more Medjool Dates' })).toBeInTheDocument();
    expect(screen.getAllByRole('group', { name: 'Quantity' })).toHaveLength(1);
  });
});
