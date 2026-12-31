import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { category } from '../../../test/fixtures';
import { renderWithIntl } from '../../../test/intl';

vi.mock('../ListingResults', () => ({
  ListingResults: ({ path, categorySlug }: { path: string; categorySlug?: string }) => (
    <p>
      results:{path}:{categorySlug ?? 'every category'}
    </p>
  ),
}));

const { ListingView } = await import('../ListingView');

const START = { sort: 'newest', freshOnly: false, page: 1 } as const;
const DOI = category({ id: 'd', slug: 'doi', nameEn: 'Doi', nameBn: 'দই' });
const DAIRY = category({ id: 'a', slug: 'dairy', nameEn: 'Dairy', nameBn: 'দুধ', children: [DOI] });
const TREE = [category(), DAIRY];

const chips = (name: string) =>
  within(screen.getByRole('navigation', { name }))
    .getAllByRole('link')
    .map((a) => [a.textContent, a.getAttribute('href'), a.getAttribute('aria-current')]);

describe('ListingView', () => {
  it('lists every product, with chips to each category', async () => {
    renderWithIntl(
      <ListingView title="All products" breadcrumb={null} categories={TREE} list={START} />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'All products' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Products' })).toBeInTheDocument();
    expect(chips('Categories')).toEqual([
      ['All', '/en/products', 'page'],
      ['Offers', '/en/offers', null],
      ['Dates', '/en/c/dates', null],
      ['Dairy', '/en/c/dairy', null],
    ]);
    expect(await screen.findByText('results:/products:every category')).toBeInTheDocument();
  });

  it('lists one category, marks its chip and offers what is beneath it', async () => {
    renderWithIntl(
      <ListingView title="দুধ" breadcrumb={null} categories={TREE} category={DAIRY} list={START} />,
      'bn',
    );
    expect(chips('বিভাগ')).toContainEqual(['দুধ', '/bn/c/dairy', 'page']);
    expect(chips('আরও নির্দিষ্ট করে দেখুন')).toEqual([['দই', '/bn/c/doi', null]]);
    expect(screen.getByRole('form')).toHaveAttribute('action', '/bn/c/dairy');
    expect(await screen.findByText('results:/c/dairy:dairy')).toBeInTheDocument();
  });

  it('shows no second row for a category with nothing beneath it, nor any without categories', () => {
    renderWithIntl(
      <ListingView title="Doi" breadcrumb={null} categories={[]} category={DOI} list={START} />,
    );
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });
});
