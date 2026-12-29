import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../../test/intl';
import { hub, product } from './fixtures';

vi.mock('../../../../lib/admin/stock/actions', () => ({ receiveStockAction: vi.fn() }));

const { receiveStockAction } = await import('../../../../lib/admin/stock/actions');
const { ReceiveProductView, ReceiveSearchView } = await import('../ReceiveView');

const found = (n = 1) => ({
  variantId: `v${n}`,
  sku: `AJW-${n}`,
  variantNameEn: '500g pack',
  productId: 'p1',
  productNameEn: 'Ajwa Dates',
});

describe('finding the product', () => {
  it('starts with a plain GET search and nothing else', () => {
    renderWithIntl(<ReceiveSearchView result={null} />);

    const form = screen.getByRole('search');
    expect(form).toHaveAttribute('action', '/admin/stock/receive');
    expect(form).toHaveAttribute('method', 'get');
    expect(screen.getByLabelText('Find the product')).toHaveAttribute('name', 'search');
    expect(screen.queryByText(/Nothing matches/)).toBeNull();
  });

  it('links each pack to its form', () => {
    renderWithIntl(<ReceiveSearchView search="ajwa" result={{ ok: true, data: [found()] }} />);

    expect(screen.getByLabelText('Find the product')).toHaveValue('ajwa');
    const link = screen.getByRole('link', { name: /Ajwa Dates/ });
    expect(link).toHaveAttribute('href', '/admin/stock/receive?product=p1&pack=v1');
    expect(link).toHaveTextContent('500g pack · AJW-1');
    expect(screen.queryByText(/Only the first/)).toBeNull();
  });

  it('says when the list was cut at twenty', () => {
    const data = Array.from({ length: 20 }, (_, n) => found(n));
    renderWithIntl(<ReceiveSearchView search="a" result={{ ok: true, data }} />);

    expect(
      screen.getByText('Only the first 20 are shown. Add another word to narrow it down.'),
    ).toBeInTheDocument();
  });

  it('says when nothing matches, or the search failed', () => {
    const { unmount } = renderWithIntl(
      <ReceiveSearchView search="zzz" result={{ ok: true, data: [] }} />,
    );
    expect(
      screen.getByText('Nothing matches. Only packs that are switched on can be received.'),
    ).toBeInTheDocument();
    unmount();

    renderWithIntl(<ReceiveSearchView search="ajwa" result={{ ok: false, status: 503 }} />);
    const alert = within(screen.getByRole('alert'));
    expect(alert.getByText('Products could not be searched just now.')).toBeInTheDocument();
    expect(alert.getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/admin/stock/receive?search=ajwa',
    );
  });
});

describe('booking the delivery', () => {
  const PACKS = [
    { variantId: 'v1', sku: 'AJW-500', nameEn: '500g pack', isActive: true },
    { variantId: 'v2', sku: 'AJW-1000', nameEn: '1kg pack', isActive: true },
    { variantId: 'v3', sku: 'AJW-OLD', nameEn: 'Old pack', isActive: false },
  ];
  const HUBS = [
    hub(),
    hub({ id: 'h2', nameEn: 'Uttara Hub' }),
    hub({ id: 'h3', nameEn: 'Dry Hub', storageTypes: ['AMBIENT'] }),
    hub({ id: 'h4', nameEn: 'Closed Hub', isActive: false }),
  ];
  const show = (over: Partial<Parameters<typeof ReceiveProductView>[0]> = {}) =>
    renderWithIntl(
      <ReceiveProductView
        product={product({ variants: PACKS })}
        hubs={{ ok: true, data: HUBS }}
        {...over}
      />,
    );
  const options = (label: string) =>
    within(screen.getByLabelText(label))
      .getAllByRole('option')
      .map((option) => option.textContent);
  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const sent = () => Object.fromEntries(vi.mocked(receiveStockAction).mock.calls[0]![1]);
  const fillIn = () => {
    type('Hub', 'h2');
    type('How many arrived', '1200');
    type('Expiry date', '2027-01-15');
    type('Lot number (optional)', 'LOT-7');
    type('Purchase cost of one pack (taka, optional)', '450.50');
    type('Note (optional)', 'Van 2');
  };

  beforeEach(() => vi.clearAllMocks());

  it('offers the packs that are on, starting from the one chosen', () => {
    show({ pack: 'v2' });

    expect(options('Pack')).toEqual(['500g pack (AJW-500)', '1kg pack (AJW-1000)']);
    expect(screen.getByLabelText('Pack')).toHaveValue('v2');
  });

  it.each([undefined, 'v3', 'nope'])('starts from the first pack for %j', (pack) => {
    show({ pack });

    expect(screen.getByLabelText('Pack')).toHaveValue('v1');
  });

  it('offers only open hubs that can store it, and chooses none of several', () => {
    show();

    expect(options('Hub')).toEqual(['Choose a hub', 'Gulshan Hub', 'Uttara Hub']);
    expect(screen.getByLabelText('Hub')).toHaveValue('');
  });

  it('chooses the hub when there is only one', () => {
    show({ hubs: { ok: true, data: [hub()] } });

    expect(options('Hub')).toEqual(['Gulshan Hub']);
    expect(screen.getByLabelText('Hub')).toHaveValue('h1');
  });

  it('asks for an expiry only where the product is perishable', () => {
    const { unmount } = show();
    expect(screen.getByLabelText('Expiry date')).toHaveAttribute('type', 'date');
    expect(screen.getByLabelText('Expiry date')).toBeRequired();
    expect(screen.getByLabelText('Expiry date')).toHaveAccessibleDescription(
      'As printed. The packs can be sold until the end of that day.',
    );
    unmount();

    show({ product: product({ variants: PACKS, isPerishable: false }) });
    expect(screen.getByLabelText('Expiry date')).not.toBeRequired();
    expect(screen.getByLabelText('Expiry date')).toHaveAccessibleDescription(
      /Leave it empty if there is none\.$/,
    );
  });

  it('sends every field, then says what was booked and empties all but pack and hub', async () => {
    vi.mocked(receiveStockAction).mockResolvedValue({ status: 'done', at: 1 });
    show({ pack: 'v2' });
    fillIn();
    fireEvent.click(screen.getByRole('button', { name: 'Receive' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Received 1,200 of 1kg pack at Uttara Hub.',
    );
    expect(receiveStockAction).toHaveBeenCalledTimes(1);
    expect(sent()).toEqual({
      variantId: 'v2',
      warehouseId: 'h2',
      quantity: '1200',
      expiry: '2027-01-15',
      lot: 'LOT-7',
      cost: '450.50',
      note: 'Van 2',
    });
    await waitFor(() => expect(screen.getByLabelText('How many arrived')).toHaveValue(''));
    expect(screen.getByLabelText('Expiry date')).toHaveValue('');
    expect(screen.getByLabelText('Lot number (optional)')).toHaveValue('');
    expect(screen.getByLabelText('Pack')).toHaveValue('v2');
    expect(screen.getByLabelText('Hub')).toHaveValue('h2');
  });

  it('keeps everything after a refusal', async () => {
    vi.mocked(receiveStockAction).mockResolvedValue({
      status: 'error',
      message: 'Not that.',
      at: 1,
    });
    show();
    fillIn();
    fireEvent.click(screen.getByRole('button', { name: 'Receive' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Not that.');
    expect(screen.getByLabelText('How many arrived')).toHaveValue('1200');
    expect(screen.getByLabelText('Expiry date')).toHaveValue('2027-01-15');
    expect(screen.getByLabelText('Hub')).toHaveValue('h2');
  });

  it('says why nothing can be received', () => {
    const { unmount } = show({ product: product({ variants: [PACKS[2]!] }) });
    expect(
      screen.getByText(
        'This product has no pack that is switched on, so nothing can be received for it.',
      ),
    ).toBeInTheDocument();
    unmount();

    show({ product: product({ variants: PACKS, storageType: 'FROZEN' }) });
    expect(
      screen.getByText('No open hub can store this product. It needs: Keep frozen.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Receive' })).toBeNull();
  });

  it('offers to try again when the hubs cannot be loaded', () => {
    show({ pack: 'v2', hubs: { ok: false, status: 503 } });

    const alert = within(screen.getByRole('alert'));
    expect(alert.getByText('The hubs could not be loaded just now.')).toBeInTheDocument();
    expect(alert.getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/admin/stock/receive?product=p1&pack=v2',
    );
  });

  it('leads on to another product, or to this one’s stock', () => {
    show();

    expect(screen.getByRole('link', { name: 'Choose another product' })).toHaveAttribute(
      'href',
      '/admin/stock/receive',
    );
    expect(screen.getByRole('link', { name: 'See its stock' })).toHaveAttribute(
      'href',
      '/admin/stock/p1',
    );
  });
});
