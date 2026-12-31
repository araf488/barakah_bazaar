import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../test/intl';

const push = vi.fn();
vi.mock('../../../i18n/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../i18n/navigation')>()),
  useRouter: () => ({ push }),
}));

const { ListingControls } = await import('../ListingControls');

const LIST = { sort: 'price_asc', freshOnly: false, page: 3 } as const;

const show = (list: Parameters<typeof ListingControls>[0]['list'] = LIST) =>
  renderWithIntl(<ListingControls path="/c/doi" action="/en/c/doi" list={list} />);

describe('ListingControls', () => {
  beforeEach(() => push.mockReset());

  it('shows the order and filter in force', () => {
    show({ ...LIST, freshOnly: true });
    expect(screen.getByRole('combobox', { name: 'Sort by' })).toHaveValue('price_asc');
    expect(screen.getByRole('checkbox', { name: 'Fresh items only' })).toBeChecked();
  });

  it('offers the orders in words', () => {
    show();
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Newest first',
      'Price: low to high',
      'Price: high to low',
    ]);
  });

  it('opens the reordered list at its first page, keeping the filter', () => {
    show({ ...LIST, freshOnly: true });
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'price_desc' } });
    expect(push).toHaveBeenCalledExactlyOnceWith(
      { pathname: '/c/doi', query: { sort: 'price_desc', fresh: '1' } },
      { scroll: false },
    );
  });

  it('switches fresh-only on, keeping the order', () => {
    show();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(push).toHaveBeenCalledExactlyOnceWith(
      { pathname: '/c/doi', query: { sort: 'price_asc', fresh: '1' } },
      { scroll: false },
    );
  });

  it('orders a search by best match first, and keeps its words', () => {
    show({ sort: 'relevance', freshOnly: false, page: 1, term: 'doi' });
    expect(screen.getAllByRole('option')[0]).toHaveTextContent('Best match');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'price_asc' } });
    expect(push.mock.calls[0]?.[0].query).toEqual({ q: 'doi', sort: 'price_asc' });
    const form = screen.getByRole('form') as HTMLFormElement;
    expect(new FormData(form).get('q')).toBe('doi');
  });

  it('is a plain form to the same address when scripts do not run', () => {
    show();
    const form = screen.getByRole('form', { name: 'Sort and filter' });
    expect(form).toHaveAttribute('action', '/en/c/doi');
    expect(form).toHaveAttribute('method', 'get');
    expect(Object.fromEntries(new FormData(form as HTMLFormElement))).toEqual({
      sort: 'price_asc',
    });
  });
});
