import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { category, product } from '../../../test/fixtures';
import { renderWithIntl } from '../../../test/intl';
import { Breadcrumb, categoryCrumb, Crumbs } from '../Breadcrumb';

describe('Breadcrumb', () => {
  const crumbs = () => within(screen.getByRole('navigation', { name: 'You are here' }));

  it('leads from home through the category to the product', () => {
    renderWithIntl(<Breadcrumb category={category()} product={product()} />);

    expect(crumbs().getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/en');
    expect(crumbs().getByRole('link', { name: 'Dates' })).toHaveAttribute('href', '/en/c/dates');
    expect(crumbs().getByText('Ajwa Dates').closest('li')).toHaveAttribute('aria-current', 'page');
  });

  it('skips the category when it is not in the tree', () => {
    renderWithIntl(<Breadcrumb category={undefined} product={product()} />);
    expect(crumbs().getAllByRole('link')).toHaveLength(1);
  });
});

describe('Crumbs', () => {
  it('names each category above in the reader’s language, and does not link the page itself', () => {
    renderWithIntl(<Crumbs links={[categoryCrumb(category())]} current="দই" />, 'bn');
    const nav = within(screen.getByRole('navigation', { name: 'আপনি এখানে আছেন' }));

    expect(nav.getAllByRole('link').map((a) => a.textContent)).toEqual(['হোম', 'খেজুর']);
    expect(nav.getByText('দই')).toHaveAttribute('aria-current', 'page');
  });
});
