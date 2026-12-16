import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CatalogTabs } from '../CatalogTabs';
import { ListingStatusPill } from '../ListingStatusPill';

describe('CatalogTabs', () => {
  it('links the three catalog pages and marks the current one', () => {
    render(<CatalogTabs current="categories" />);

    expect(screen.getByRole('navigation', { name: 'Catalog pages' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Products' })).toHaveAttribute(
      'href',
      '/admin/catalog',
    );
    expect(screen.getByRole('link', { name: 'Categories' })).toHaveAttribute(
      'href',
      '/admin/catalog/categories',
    );
    expect(screen.getByRole('link', { name: 'Import' })).toHaveAttribute(
      'href',
      '/admin/catalog/import',
    );
    expect(screen.getByRole('link', { name: 'Categories' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Products' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Import' })).not.toHaveAttribute('aria-current');
  });

  it.each([
    ['products', 'Products'],
    ['import', 'Import'],
  ] as const)('marks %s current', (current, name) => {
    render(<CatalogTabs current={current} />);

    expect(screen.getAllByRole('link').filter((link) => link.hasAttribute('aria-current'))).toEqual(
      [screen.getByRole('link', { name })],
    );
  });
});

describe('ListingStatusPill', () => {
  it.each([
    ['PUBLISHED', 'Live'],
    ['SCHEDULED', 'Scheduled'],
    ['DRAFT', 'Draft'],
    ['INACTIVE', 'Switched off'],
  ] as const)('says %s in words', (status, word) => {
    render(<ListingStatusPill status={status} />);

    expect(screen.getByText(word)).toBeInTheDocument();
  });
});
