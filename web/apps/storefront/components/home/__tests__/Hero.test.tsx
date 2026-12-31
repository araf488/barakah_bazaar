import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithIntl } from '../../../test/intl';
import { Hero } from '../Hero';

describe('Hero', () => {
  it('leads with the Bangla headline on a Bangla page', () => {
    renderWithIntl(<Hero />, 'bn');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('আপন ঘরেরহালাল বাজার।');
  });

  it('leads with the English headline on an English page', () => {
    renderWithIntl(<Hero />, 'en');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Halal groceries,delivered to your door.',
    );
  });

  it.each([
    ['en' as const, 'See all products', '/en/products'],
    ['bn' as const, 'সব পণ্য দেখুন', '/bn/products'],
  ])('leads to the products from its one call to action (%s)', (locale, name, href) => {
    renderWithIntl(<Hero />, locale);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
  });

  it('loads its photograph first and describes what it shows', () => {
    renderWithIntl(<Hero />);
    const img = screen.getByRole('img', {
      name: 'Vegetables and green bananas piled high at a market stall',
    });

    expect(img).toHaveAttribute('fetchpriority', 'high');
    expect(img).not.toHaveAttribute('loading', 'lazy');
    expect(img).toHaveAttribute('width', '1000');
    expect(img).toHaveAttribute('height', '1200');
  });

  it('states no customer counts, ratings or certification it cannot source', () => {
    renderWithIntl(<Hero />);
    expect(screen.queryByText(/\d+\+|★|certified/i)).not.toBeInTheDocument();
  });
});
