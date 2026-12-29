import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithIntl } from '../../../test/intl';
import { Pagination } from '../Pagination';

const show = (page: number, totalPages: number, label?: string) =>
  renderWithIntl(
    <Pagination
      page={page}
      meta={{ totalPages, hasNextPage: page < totalPages }}
      hrefOf={(to) => `/list?page=${to}`}
      label={label}
    />,
  );
const links = () =>
  screen.queryAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')]);

describe('Pagination', () => {
  it.each([0, 1])('draws nothing for %i pages', (pages) => {
    show(1, pages);

    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('offers only next on the first page and only previous on the last', () => {
    const { unmount } = show(1, 3);
    expect(links()).toEqual([['Next page', '/list?page=2']]);
    unmount();

    show(3, 3);
    expect(links()).toEqual([['Previous page', '/list?page=2']]);
  });

  it('offers both in between, and names the list when asked', () => {
    show(2, 3, 'Batches');

    expect(screen.getByRole('navigation', { name: 'Batches, Page 2 of 3' })).toBeInTheDocument();
    expect(links()).toEqual([
      ['Previous page', '/list?page=1'],
      ['Next page', '/list?page=3'],
    ]);
  });
});
