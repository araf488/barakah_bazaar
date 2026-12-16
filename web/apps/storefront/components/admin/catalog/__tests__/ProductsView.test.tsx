import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { ProductPage } from '../../../../lib/admin/catalog/api';
import { renderWithIntl } from '../../../../test/intl';
import { ProductsView } from '../ProductsView';
import { category, summary } from './fixtures';

const CAT = '0b9c1f2e-3a4d-4e5f-8a6b-7c8d9e0f1a2b';
const page = (items = [summary()], meta: Partial<ProductPage['meta']> = {}) => ({
  ok: true as const,
  data: {
    items,
    meta: {
      page: 1,
      limit: 20,
      totalItems: items.length,
      totalPages: 1,
      hasNextPage: false,
      ...meta,
    },
  },
});

describe('ProductsView', () => {
  it('lists each product with its names, category, variants, price and status', () => {
    renderWithIntl(<ProductsView query={{ page: 1 }} result={page()} categories={[]} />);

    const row = screen.getByRole('link', { name: /Ajwa Dates/ });
    expect(row).toHaveAttribute('href', '/admin/catalog/p1');
    expect(within(row).getByText('আজওয়া খেজুর')).toBeInTheDocument();
    expect(within(row).getByText('Dates')).toBeInTheDocument();
    expect(within(row).getByText('2 variants')).toBeInTheDocument();
    expect(within(row).getByText('from ৳125.50')).toBeInTheDocument();
    expect(within(row).getByText('Live')).toBeInTheDocument();
    expect(screen.getByText('1 product')).toBeInTheDocument();
  });

  it('shows a dash and no variants for a product without any', () => {
    renderWithIntl(
      <ProductsView
        query={{ page: 1 }}
        result={page([summary({ variantCount: 0, fromPricePoysha: null, status: 'DRAFT' })])}
        categories={[]}
      />,
    );

    const row = screen.getByRole('link', { name: /Ajwa Dates/ });
    expect(within(row).getByText('No variants yet')).toBeInTheDocument();
    expect(within(row).getByText('—')).toBeInTheDocument();
    expect(within(row).getByText('Draft')).toBeInTheDocument();
  });

  it('shows the product picture when there is one', () => {
    const { container } = renderWithIntl(
      <ProductsView
        query={{ page: 1 }}
        result={page([summary({ imageUrl: 'https://cdn.test/a.png' })])}
        categories={[]}
      />,
    );

    expect(container.querySelector('img')).toHaveAttribute('src', 'https://cdn.test/a.png');
  });

  it('links to a new product', () => {
    renderWithIntl(<ProductsView query={{ page: 1 }} result={page()} categories={[]} />);

    expect(screen.getByRole('link', { name: 'New product' })).toHaveAttribute(
      'href',
      '/admin/catalog/new',
    );
  });

  it('searches by a plain GET form that keeps the status filter', () => {
    const { container } = renderWithIntl(
      <ProductsView
        query={{ page: 2, status: 'DRAFT', search: 'ajwa', categoryId: CAT }}
        result={page()}
        categories={[
          category({ id: CAT, nameEn: 'Dates' }),
          category({ id: 'other', nameEn: 'Honey' }),
        ]}
      />,
    );

    const form = screen.getByRole('search');
    expect(form).toHaveAttribute('action', '/admin/catalog');
    expect(form).toHaveAttribute('method', 'get');
    expect(screen.getByLabelText('Search products')).toHaveValue('ajwa');
    expect(screen.getByLabelText('Category')).toHaveValue(CAT);
    expect(
      within(screen.getByLabelText('Category'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['All categories', 'Dates', 'Honey']);
    expect(container.querySelector('input[type=hidden][name=status]')).toHaveValue('DRAFT');
    expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument();
  });

  it('has no hidden status input without a status filter', () => {
    const { container } = renderWithIntl(
      <ProductsView query={{ page: 1 }} result={page()} categories={[]} />,
    );

    expect(container.querySelector('input[name=status]')).toBeNull();
  });

  it('filters by status with links that keep the search and go back to page 1', () => {
    renderWithIntl(
      <ProductsView
        query={{ page: 3, status: 'DRAFT', search: 'ajwa' }}
        result={page()}
        categories={[]}
      />,
    );

    const filter = within(screen.getByRole('navigation', { name: 'Filter by status' }));
    expect(filter.getByRole('link', { name: 'All' })).toHaveAttribute(
      'href',
      '/admin/catalog?search=ajwa',
    );
    expect(filter.getByRole('link', { name: 'Live' })).toHaveAttribute(
      'href',
      '/admin/catalog?status=PUBLISHED&search=ajwa',
    );
    expect(filter.getByRole('link', { name: 'Scheduled' })).toHaveAttribute(
      'href',
      '/admin/catalog?status=SCHEDULED&search=ajwa',
    );
    expect(filter.getByRole('link', { name: 'Switched off' })).toHaveAttribute(
      'href',
      '/admin/catalog?status=INACTIVE&search=ajwa',
    );
    expect(filter.getByRole('link', { name: 'Draft' })).toHaveAttribute('aria-current', 'page');
    expect(filter.getByRole('link', { name: 'All' })).not.toHaveAttribute('aria-current');
  });

  it('marks All current without a status filter', () => {
    renderWithIntl(<ProductsView query={{ page: 1 }} result={page()} categories={[]} />);

    expect(
      within(screen.getByRole('navigation', { name: 'Filter by status' })).getByRole('link', {
        name: 'All',
      }),
    ).toHaveAttribute('aria-current', 'page');
  });

  it('pages with previous and next links that keep the filters', () => {
    renderWithIntl(
      <ProductsView
        query={{ page: 2, status: 'PUBLISHED' }}
        result={page([summary()], { page: 2, totalPages: 3, hasNextPage: true })}
        categories={[]}
      />,
    );

    const nav = screen.getByRole('navigation', { name: 'Page 2 of 3' });
    expect(within(nav).getByText('Page 2 of 3')).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Previous page' })).toHaveAttribute(
      'href',
      '/admin/catalog?status=PUBLISHED',
    );
    expect(within(nav).getByRole('link', { name: 'Next page' })).toHaveAttribute(
      'href',
      '/admin/catalog?status=PUBLISHED&page=3',
    );
  });

  it('offers no previous link on page 1 and no next link on the last page', () => {
    const { unmount } = renderWithIntl(
      <ProductsView
        query={{ page: 1 }}
        result={page([summary()], { totalPages: 2, hasNextPage: true })}
        categories={[]}
      />,
    );
    expect(screen.queryByRole('link', { name: 'Previous page' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Next page' })).toHaveAttribute(
      'href',
      '/admin/catalog?page=2',
    );
    unmount();

    renderWithIntl(
      <ProductsView
        query={{ page: 2 }}
        result={page([summary()], { page: 2, totalPages: 2, hasNextPage: false })}
        categories={[]}
      />,
    );
    expect(screen.queryByRole('link', { name: 'Next page' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Previous page' })).toHaveAttribute(
      'href',
      '/admin/catalog',
    );
  });

  it('shows no pagination for a single page', () => {
    renderWithIntl(<ProductsView query={{ page: 1 }} result={page()} categories={[]} />);

    expect(screen.queryByText(/^Page \d+ of/)).toBeNull();
  });

  it('says there are no products yet when nothing is filtered', () => {
    renderWithIntl(<ProductsView query={{ page: 1 }} result={page([])} categories={[]} />);

    expect(
      screen.getByText('No products yet. Add one, or import a spreadsheet.'),
    ).toBeInTheDocument();
  });

  it.each([{ status: 'DRAFT' as const }, { search: 'x' }, { categoryId: CAT }])(
    'says no products match when filtered by %j',
    (filter) => {
      renderWithIntl(
        <ProductsView query={{ page: 1, ...filter }} result={page([])} categories={[]} />,
      );

      expect(screen.getByText('No products match.')).toBeInTheDocument();
    },
  );

  it('shows an alert with a retry link, and no count, when the list cannot be loaded', () => {
    renderWithIntl(
      <ProductsView
        query={{ page: 2, status: 'DRAFT' }}
        result={{ ok: false, status: 503 }}
        categories={[]}
      />,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Products could not be loaded just now.');
    expect(within(alert).getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/admin/catalog?status=DRAFT&page=2',
    );
    expect(screen.queryByText(/^\d+ products$/)).toBeNull();
  });
});
