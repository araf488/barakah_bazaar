import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { product } from '../../../test/fixtures';
import { renderWithIntl } from '../../../test/intl';

vi.mock('../../../lib/wishlist/actions', () => ({ setSavedAction: vi.fn() }));
vi.mock('../../../lib/cart/actions', () => ({
  quickAddAction: vi.fn(),
  setQuantityAction: vi.fn(),
}));

const { SaveButton } = await import('../SaveButton');
const { SavedProducts } = await import('../SavedProducts');
const { setSavedAction } = await import('../../../lib/wishlist/actions');

const press = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};
const sentForm = () => Object.fromEntries(vi.mocked(setSavedAction).mock.calls[0]?.[1] ?? []);

beforeEach(() => vi.mocked(setSavedAction).mockReset());

describe('SaveButton', () => {
  it('saves the product, then offers to let it go again', async () => {
    vi.mocked(setSavedAction).mockResolvedValue({ saved: true });
    renderWithIntl(<SaveButton slug="ajwa-dates" name="Ajwa Dates" saved={false} />);

    await press('Save Ajwa Dates for later');

    expect(sentForm()).toEqual({ slug: 'ajwa-dates', save: '1' });
    expect(
      await screen.findByRole('button', { name: 'Saved Ajwa Dates for later' }),
    ).toBeInTheDocument();
  });

  it('removes one that is saved', async () => {
    vi.mocked(setSavedAction).mockResolvedValue({ saved: false });
    renderWithIntl(<SaveButton slug="ajwa-dates" name="Ajwa Dates" saved />);

    await press('Saved Ajwa Dates for later');

    expect(sentForm()).toEqual({ slug: 'ajwa-dates', save: '' });
  });

  it('says why it could not', async () => {
    vi.mocked(setSavedAction).mockResolvedValue({ saved: false, error: 'full' });
    renderWithIntl(<SaveButton slug="ajwa-dates" name="Ajwa Dates" saved={false} />);

    await press('Save Ajwa Dates for later');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your list holds 100 products. Remove one to save another.',
    );
  });
});

describe('SavedProducts', () => {
  const show = (result: Parameters<typeof SavedProducts>[0]['result']) =>
    renderWithIntl(<SavedProducts result={result} cartLines={new Map()} />);

  it('shows each product with a way off the list', async () => {
    vi.mocked(setSavedAction).mockResolvedValue({ saved: false });
    show({
      ok: true,
      items: [product(), product({ id: 'p2', slug: 'doi', nameEn: 'Doi', inStock: false })],
    });

    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[1] as HTMLElement).getByText('Sold out')).toBeInTheDocument();

    await press('Remove Doi from your list');
    expect(sentForm()).toEqual({ slug: 'doi' });
  });

  it('explains an empty list and leads to the products', () => {
    show({ ok: true, items: [] });
    expect(screen.getByText(/You have not saved anything yet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse products' })).toHaveAttribute(
      'href',
      '/en/products',
    );
  });

  it('says so when the list could not be loaded', () => {
    show({ ok: false });
    expect(screen.getByRole('alert')).toHaveTextContent('could not be loaded');
    expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/en/account/wishlist',
    );
  });
});
