import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../../test/intl';
import { batch, change, hub, line, paged, product } from './fixtures';

vi.mock('../../../../lib/admin/stock/actions', () => ({
  setLowLevelAction: vi.fn(),
  setBatchCostAction: vi.fn(),
  adjustStockAction: vi.fn(),
  writeOffBatchAction: vi.fn(),
}));

const { ProductStockView } = await import('../ProductStockView');

const QUERY = { batches: 'live', batchPage: 1, historyPage: 1 } as const;
const show = (over: Partial<Parameters<typeof ProductStockView>[0]> = {}) =>
  renderWithIntl(
    <ProductStockView
      product={product()}
      hubs={[hub()]}
      query={QUERY}
      batches={paged([batch()])}
      changes={paged([change()])}
      role="SUPER_ADMIN"
      {...over}
    />,
  );
const region = (name: string) => within(screen.getByRole('region', { name }));

it('opens the delivery form for this product', () => {
  show({ role: 'WAREHOUSE' });

  expect(screen.getByRole('link', { name: 'Receive delivery' })).toHaveAttribute(
    'href',
    '/admin/stock/receive?product=p1',
  );
});

describe('the heading', () => {
  it('names the product, how to keep it, and whether it sells', () => {
    show();

    expect(screen.getByRole('heading', { level: 1, name: 'Ajwa Dates' })).toBeInTheDocument();
    expect(screen.getByText('On sale')).toBeInTheDocument();
    expect(screen.getByText('Keep chilled · Perishable · Keeps for 3 d')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All stock' })).toHaveAttribute('href', '/admin/stock');
  });

  it('says less about a product that keeps', () => {
    show({
      product: product({
        storageType: 'AMBIENT',
        isPerishable: false,
        shelfLifeHours: null,
        isOnSale: false,
      }),
    });

    expect(screen.getByText('Room temperature')).toBeInTheDocument();
    expect(screen.getByText('Not on sale')).toBeInTheDocument();
    expect(screen.queryByText('On sale')).toBeNull();
  });

  it('links to the catalog only for a role that may open it', () => {
    const { unmount } = show();
    expect(screen.getByRole('link', { name: 'Open in catalog' })).toHaveAttribute(
      'href',
      '/admin/catalog/p1',
    );
    unmount();

    show({ role: 'WAREHOUSE' });
    expect(screen.queryByRole('link', { name: 'Open in catalog' })).toBeNull();
  });
});

describe('stock by hub', () => {
  const figures = () =>
    region('Stock by hub')
      .getAllByRole('term')
      .map((term) => [term.textContent, term.nextSibling?.textContent]);

  it('gives a hub’s four counts', () => {
    show({
      product: product({
        lines: [
          line({
            quantityOnHand: 1240,
            quantityReserved: 30,
            quantityExpired: 10,
            quantityAvailable: 1200,
          }),
        ],
      }),
    });

    const panel = region('Stock by hub');
    expect(panel.getByRole('heading', { name: '500g pack' })).toBeInTheDocument();
    expect(panel.getByText('AJW-500')).toBeInTheDocument();
    expect(panel.getByRole('listitem')).toHaveTextContent('Gulshan Hub DHK-GUL');
    expect(figures()).toEqual([
      ['To sell', '1,200'],
      ['On the shelf', '1,240'],
      ['Reserved', '30'],
      ['Expired', '10'],
    ]);
  });

  it.each([
    [null, 'Low at 5 left, the default'],
    [0, 'Low-stock alert off'],
    [1500, 'Low at 1,500 left'],
  ])('puts a level of %j as "%s"', (reorderLevel, text) => {
    show({ product: product({ lines: [line({ reorderLevel })] }) });

    expect(region('Stock by hub').getByText(text)).toBeInTheDocument();
  });

  it('names what each Change changes', () => {
    const { container } = show();

    expect(
      [...container.querySelectorAll('#batches summary, [aria-labelledby=hub-stock-title] summary')]
        .map((summary) => summary.getAttribute('aria-label'))
        .filter((label) => label?.includes('low-stock')),
    ).toEqual(['Change the low-stock level of 500g pack at Gulshan Hub']);
  });

  it('offers to correct each count, by pack and hub', () => {
    const { container } = show();

    expect(
      container.querySelector('[aria-label="Correct the count of 500g pack at Gulshan Hub"]'),
    ).toHaveTextContent('Correct the count');
  });

  it('puts each hub under its own pack, and says which packs no hub has had', () => {
    show({
      product: product({
        variants: [
          { variantId: 'v1', sku: 'AJW-500', nameEn: '500g pack', isActive: true },
          { variantId: 'v2', sku: 'AJW-1000', nameEn: '1kg pack', isActive: false },
          { variantId: 'v3', sku: 'AJW-2000', nameEn: '2kg pack', isActive: true },
        ],
        lines: [line(), line({ variantId: 'v2', warehouseNameEn: 'Uttara Hub' })],
      }),
    });

    const pack = (name: string) =>
      within(screen.getByRole('heading', { name }).parentElement!.parentElement!);
    expect(pack('500g pack').getByRole('listitem')).toHaveTextContent('Gulshan Hub');
    expect(pack('500g pack').queryByText('Switched off')).toBeNull();
    expect(pack('1kg pack').getByRole('listitem')).toHaveTextContent('Uttara Hub');
    expect(pack('1kg pack').getByText('Switched off')).toBeInTheDocument();
    expect(pack('2kg pack').getByText('No hub has stocked this pack yet.')).toBeInTheDocument();
  });

  it('marks a hub that is out or low, unless the pack is not on sale', () => {
    show({
      product: product({
        lines: [
          line({ warehouseId: 'a', quantityAvailable: 0 }),
          line({ warehouseId: 'b', quantityAvailable: 2, isLow: true }),
          line({ warehouseId: 'c', quantityAvailable: 0, isOnSale: false }),
        ],
      }),
    });

    const [out, low, off] = region('Stock by hub').getAllByRole('listitem');
    expect(within(out!).getByText('Out')).toBeInTheDocument();
    expect(within(low!).getByText('Low')).toBeInTheDocument();
    expect(within(off!).queryByText('Out')).toBeNull();
  });

  it('says when a hub is closed', () => {
    show({ hubs: [hub({ isActive: false })] });

    expect(region('Stock by hub').getByRole('listitem')).toHaveTextContent(
      'Gulshan Hub (closed) DHK-GUL',
    );
  });

  it('says when there is no pack to stock', () => {
    show({ product: product({ variants: [], lines: [] }) });

    expect(
      screen.getByText('This product has no packs yet, so there is nothing to stock.'),
    ).toBeInTheDocument();
  });
});

describe('batches', () => {
  it('gives the units left, lot, delivery and expiry', () => {
    show();

    const item = region('Batches').getByText('42 left').closest('li')!;
    expect(item).toHaveTextContent('500g pack · DHK-GUL');
    expect(item).toHaveTextContent('Lot LOT-7 · Received 20 Dec 2026');
    expect(item).toHaveTextContent('Expires 15 Jan 2027');
    expect(item).not.toHaveTextContent(/Expired \d/);
  });

  it('marks one past its expiry', () => {
    show({ batches: paged([batch({ isExpired: true })]) });

    expect(region('Batches').getByText('Expired 15 Jan 2027')).toBeInTheDocument();
    expect(region('Batches').queryByText(/^Expires/)).toBeNull();
  });

  it('says when there is no lot number or expiry', () => {
    show({ batches: paged([batch({ batchCode: null, expiresAt: null })]) });

    const item = region('Batches').getByText('42 left').closest('li')!;
    expect(item).toHaveTextContent('No lot number · Received');
    expect(item).toHaveTextContent('No expiry date');
  });

  it('shows no cost, and no form for it, when the API leaves it out', () => {
    show();

    expect(region('Batches').queryByLabelText('Purchase cost of one unit (taka)')).toBeNull();
    expect(region('Batches').queryByText(/each|Purchase cost/)).toBeNull();
  });

  it.each([
    [45050, '৳450.50 each'],
    [null, 'Purchase cost not entered'],
  ])('shows a cost of %j as %s, with its form', (unitCostPoysha, text) => {
    show({ batches: paged([batch({ unitCostPoysha })]) });

    const panel = region('Batches');
    expect(panel.getByText(text)).toBeInTheDocument();
    expect(panel.getByText(text).closest('summary')).toHaveAttribute(
      'aria-label',
      'Change the purchase cost of Lot LOT-7, 500g pack at DHK-GUL',
    );
    expect(panel.getByLabelText('Purchase cost of one unit (taka)')).toBeInTheDocument();
  });

  it('offers one click for an expired batch, and part of any batch', () => {
    show({
      batches: paged([
        batch({ id: 'a', batchCode: 'OLD', quantity: 1200, isExpired: true }),
        batch({ id: 'b', batchCode: 'NEW' }),
        batch({ id: 'c', batchCode: 'GONE', quantity: 0 }),
      ]),
    });

    const panel = region('Batches');
    expect(
      panel.getAllByRole('button', { name: /^Write off all/ }).map((button) => button.ariaLabel),
    ).toEqual(['Write off all 1,200 of Lot OLD, 500g pack at DHK-GUL']);
    const rows = panel.getAllByRole('listitem').filter((row) => row.textContent?.includes('left'));
    expect(within(rows[1]!).getByLabelText('How many units')).toBeInTheDocument();
    expect(within(rows[2]!).queryByLabelText('How many units')).toBeNull();
  });

  it('switches between shelf and used up from page 1, keeping the history page', () => {
    show({ query: { batches: 'empty', batchPage: 3, historyPage: 2 } });

    const links = within(screen.getByRole('navigation', { name: 'Show batches' })).getAllByRole(
      'link',
    );
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['On the shelf', '/admin/stock/p1?historyPage=2#batches'],
      ['Used up', '/admin/stock/p1?batches=empty&historyPage=2#batches'],
    ]);
    expect(links[1]).toHaveAttribute('aria-current', 'page');
    expect(links[0]).not.toHaveAttribute('aria-current');
  });

  it('pages on its own', () => {
    show({
      query: { ...QUERY, historyPage: 2 },
      batches: paged([batch()], { totalPages: 2, hasNextPage: true }),
    });

    const nav = within(screen.getByRole('navigation', { name: 'Batches, Page 1 of 2' }));
    expect(nav.getByRole('link', { name: 'Next page' })).toHaveAttribute(
      'href',
      '/admin/stock/p1?batchPage=2&historyPage=2#batches',
    );
  });

  it.each([
    ['live', 'No batch has units left.'],
    ['empty', 'No batch has been used up yet.'],
  ] as const)('with none %s says so', (batches, message) => {
    show({ query: { ...QUERY, batches }, batches: paged([]) });

    expect(region('Batches').getByText(message)).toBeInTheDocument();
  });

  it('leads back to its first page from one past the end', () => {
    show({ query: { ...QUERY, batchPage: 5 }, batches: paged([], { totalItems: 4 }) });

    expect(region('Batches').getByRole('link', { name: 'Go to the first page' })).toHaveAttribute(
      'href',
      '/admin/stock/p1#batches',
    );
  });
});

describe('history', () => {
  it('says what changed, by whom, where and when, in Dhaka time', () => {
    show();

    const item = region('History').getByText('+40').closest('li')!;
    expect(item).toHaveTextContent('Delivery received by Rahim Uddin');
    expect(item).toHaveTextContent('500g pack · DHK-GUL · Lot LOT-7');
    expect(item).toHaveTextContent('20 Dec 2026, 10:42 am');
  });

  it('shows a removal with its note', () => {
    show({
      changes: paged([
        change({ delta: -1200, reason: 'DAMAGE', note: 'Box crushed', batchCode: null }),
      ]),
    });

    const item = region('History').getByText('-1,200').closest('li')!;
    expect(item).toHaveTextContent('Damaged by Rahim Uddin');
    expect(item).toHaveTextContent('Box crushed');
    expect(item).not.toHaveTextContent('Lot');
  });

  it('names nobody for a sale, and says so when staff have no name set', () => {
    show({
      changes: paged([
        change({ id: 'a', delta: -2, reason: 'SALE', actorName: null }),
        change({ id: 'b', delta: 7, reason: 'ADJUSTMENT', actorName: null }),
      ]),
    });

    const [sale, count] = region('History').getAllByRole('listitem');
    expect(sale).toHaveTextContent('Sent out500g pack');
    expect(sale).not.toHaveTextContent(' by ');
    expect(count).toHaveTextContent('Count corrected by a staff member with no name set');
  });

  it('pages on its own, keeping the batches as they are', () => {
    show({
      query: { batches: 'empty', batchPage: 2, historyPage: 2 },
      changes: paged([change()], { totalPages: 3, hasNextPage: true }),
    });

    const nav = within(screen.getByRole('navigation', { name: 'History, Page 2 of 3' }));
    expect(nav.getByRole('link', { name: 'Previous page' })).toHaveAttribute(
      'href',
      '/admin/stock/p1?batches=empty&batchPage=2#history',
    );
    expect(nav.getByRole('link', { name: 'Next page' })).toHaveAttribute(
      'href',
      '/admin/stock/p1?batches=empty&batchPage=2&historyPage=3#history',
    );
  });

  it('says when nothing has changed yet, or the page is past the end', () => {
    const { unmount } = show({ changes: paged([]) });
    expect(screen.getByText('Nothing has changed the count yet.')).toBeInTheDocument();
    unmount();

    show({ query: { ...QUERY, historyPage: 8 }, changes: paged([], { totalItems: 12 }) });
    expect(region('History').getByRole('link', { name: 'Go to the first page' })).toHaveAttribute(
      'href',
      '/admin/stock/p1#history',
    );
  });
});

it('fails one list at a time, with a link that asks for it again', () => {
  show({
    query: { batches: 'live', batchPage: 2, historyPage: 3 },
    batches: { ok: false, status: 503 },
    changes: { ok: false, status: 500 },
  });

  const batches = within(region('Batches').getByRole('alert'));
  expect(batches.getByText('The batches could not be loaded just now.')).toBeInTheDocument();
  expect(batches.getByRole('link', { name: 'Try again' })).toHaveAttribute(
    'href',
    '/admin/stock/p1?batchPage=2&historyPage=3#batches',
  );
  const history = within(region('History').getByRole('alert'));
  expect(history.getByText('The history could not be loaded just now.')).toBeInTheDocument();
  expect(history.getByRole('link', { name: 'Try again' })).toHaveAttribute(
    'href',
    '/admin/stock/p1?batchPage=2&historyPage=3#history',
  );
  expect(region('Stock by hub').getByRole('heading', { name: '500g pack' })).toBeInTheDocument();
});
