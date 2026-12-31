import { act, fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../test/intl';

vi.mock('../../../lib/orders/actions', () => ({ reorderAction: vi.fn() }));
vi.mock('../../../lib/cartEvents', () => ({ openCart: vi.fn() }));

const { OrderAgain } = await import('../OrderAgain');
const { reorderAction } = await import('../../../lib/orders/actions');
const { openCart } = await import('../../../lib/cartEvents');

const short = (basketQuantity: number, over = {}) => ({
  productNameEn: 'Ajwa Dates',
  productNameBn: 'আজওয়া খেজুর',
  variantNameEn: '500g',
  orderedQuantity: 5,
  basketQuantity,
  ...over,
});
const outcome = (shortfalls: ReturnType<typeof short>[]) =>
  vi.mocked(reorderAction).mockResolvedValue({ status: 'done', shortfalls, at: 1 });

const press = async (locale: 'en' | 'bn' = 'en') => {
  renderWithIntl(<OrderAgain orderId="order-1" lineCount={2} />, locale);
  await act(async () => {
    fireEvent.click(screen.getByRole('button'));
  });
};

describe('OrderAgain', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sends the order, says the products are in the cart and opens it on request', async () => {
    outcome([]);
    await press();

    expect(vi.mocked(reorderAction).mock.calls[0]?.[1].get('orderId')).toBe('order-1');
    expect(await screen.findByRole('status')).toHaveTextContent('These products are in your cart.');
    fireEvent.click(screen.getByRole('button', { name: 'Open cart' }));
    expect(openCart).toHaveBeenCalledTimes(1);
  });

  it('names what is missing and what there are fewer of', async () => {
    outcome([short(2), short(0, { productNameEn: 'Doi', variantNameEn: '1 kg' })]);
    await press();

    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('The rest is in your cart.');
    expect(status).toHaveTextContent('Ajwa Dates (500g): 2 of 5 in your cart');
    expect(status).toHaveTextContent('Doi (1 kg): not available now');
  });

  it('says it in Bangla, with Bangla numbers', async () => {
    outcome([short(2)]);
    await press('bn');

    expect(await screen.findByRole('status')).toHaveTextContent(
      'আজওয়া খেজুর (500g): ৫টির মধ্যে ২টি কার্টে আছে',
    );
  });

  it('offers no cart when nothing of the order can be bought', async () => {
    outcome([short(0), short(0, { productNameEn: 'Doi' })]);
    await press();

    expect(await screen.findByRole('status')).toHaveTextContent(
      'None of these products can be bought right now.',
    );
    expect(screen.queryByRole('button', { name: 'Open cart' })).not.toBeInTheDocument();
  });

  it('says why it could not', async () => {
    vi.mocked(reorderAction).mockResolvedValue({ status: 'error', error: 'signedOut', at: 1 });
    await press();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sign in again to order these products.',
    );
  });
});
