import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../../test/intl';
import { category, detail } from './fixtures';

vi.mock('../../../../lib/admin/catalog/actions', () => ({
  createProductAction: vi.fn(),
  updateProductAction: vi.fn(),
  setPublishedAction: vi.fn(),
}));

const actions = await import('../../../../lib/admin/catalog/actions');
const { ProductForm } = await import('../ProductForm');
const { PublishControl } = await import('../PublishControl');

const sent = (action: unknown) =>
  Object.fromEntries(vi.mocked(action as (p: unknown, f: FormData) => unknown).mock.calls[0]![1]);
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const options = (label: string) =>
  within(screen.getByLabelText(label))
    .getAllByRole('option')
    .map((option) => option.textContent);

beforeEach(() => vi.clearAllMocks());

describe('ProductForm, new product', () => {
  const cats = [category(), category({ id: 'c2', nameEn: 'Honey' })];

  it('fills the slug from the English name', () => {
    renderWithIntl(<ProductForm categories={cats} />);

    type('Name in English', 'Ajwa Dates 500g');

    expect(screen.getByLabelText('Slug (web address)')).toHaveValue('ajwa-dates-500g');
    expect(
      screen.getByText(
        'Used in the product’s link: /p/ajwa-dates-500g. Lowercase letters, digits and hyphens.',
      ),
    ).toBeInTheDocument();
  });

  it('shows an ellipsis in the hint while the slug is empty', () => {
    renderWithIntl(<ProductForm categories={cats} />);

    expect(
      screen.getByText('Used in the product’s link: /p/…. Lowercase letters, digits and hyphens.'),
    ).toBeInTheDocument();
  });

  it('stops filling the slug once staff edit it', () => {
    renderWithIntl(<ProductForm categories={cats} />);
    type('Name in English', 'Ajwa');
    type('Slug (web address)', 'my-own-slug');

    type('Name in English', 'Ajwa Dates Premium');

    expect(screen.getByLabelText('Slug (web address)')).toHaveValue('my-own-slug');
  });

  it('starts as unit pricing and room-temperature storage, not perishable', () => {
    renderWithIntl(<ProductForm categories={cats} />);

    expect(screen.getByLabelText('Priced')).toHaveValue('UNIT');
    expect(options('Priced')).toEqual(['By the item', 'By weight']);
    expect(screen.getByLabelText('Storage')).toHaveValue('AMBIENT');
    expect(options('Storage')).toEqual(['Room temperature', 'Chilled', 'Frozen']);
    expect(
      screen.getByLabelText('Perishable: must stay fresh, such as doi or fresh fruit'),
    ).not.toBeChecked();
    expect(screen.getByLabelText('Category')).toHaveValue('');
  });

  it('lists only active categories', () => {
    renderWithIntl(
      <ProductForm
        categories={[...cats, category({ id: 'c3', nameEn: 'Old', isActive: false })]}
      />,
    );

    expect(options('Category')).toEqual(['Choose a category', 'Dates', 'Honey']);
  });

  it('creates the draft from what was typed', async () => {
    vi.mocked(actions.createProductAction).mockResolvedValue({
      status: 'error',
      message: 'That slug is already used.',
      at: 1,
    });
    renderWithIntl(<ProductForm categories={cats} />);
    type('Name in English', 'Ajwa Dates');
    type('Name in Bangla', 'আজওয়া');
    type('Category', 'c2');
    type('Priced', 'WEIGHT');
    type('Storage', 'CHILLED');
    fireEvent.click(
      screen.getByLabelText('Perishable: must stay fresh, such as doi or fresh fruit'),
    );
    type('Shelf life (hours)', '48');
    fireEvent.click(screen.getByRole('button', { name: 'Create draft' }));

    await waitFor(() => expect(actions.createProductAction).toHaveBeenCalled());
    expect(sent(actions.createProductAction)).toMatchObject({
      nameEn: 'Ajwa Dates',
      nameBn: 'আজওয়া',
      slug: 'ajwa-dates',
      categoryId: 'c2',
      pricingMode: 'WEIGHT',
      storageType: 'CHILLED',
      isPerishable: 'on',
      shelfLifeHours: '48',
    });
    expect(sent(actions.createProductAction)).not.toHaveProperty('productId');
    expect(actions.updateProductAction).not.toHaveBeenCalled();
  });

  it('shows the refusal and keeps what was typed', async () => {
    vi.mocked(actions.createProductAction).mockResolvedValue({
      status: 'error',
      message: 'That slug is already used.',
      at: 1,
    });
    renderWithIntl(<ProductForm categories={cats} />);
    type('Name in English', 'Ajwa Dates');
    fireEvent.click(screen.getByRole('button', { name: 'Create draft' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('That slug is already used.');
    expect(screen.getByLabelText('Name in English')).toHaveValue('Ajwa Dates');
    expect(screen.getByLabelText('Slug (web address)')).toHaveValue('ajwa-dates');
  });
});

describe('ProductForm, existing product', () => {
  const cats = [
    category(),
    category({ id: 'c2', nameEn: 'Honey' }),
    category({ id: 'c3', nameEn: 'Retired', isActive: false }),
    category({ id: 'c4', nameEn: 'Gone', isActive: false }),
  ];

  it('starts from the saved values', () => {
    renderWithIntl(
      <ProductForm
        categories={cats}
        product={detail({
          descriptionBn: 'মিষ্টি',
          isPerishable: true,
          shelfLifeHours: 72,
          maxDeliveryDistanceKm: 15,
          pricingMode: 'WEIGHT',
          storageType: 'FROZEN',
        })}
      />,
    );

    expect(screen.getByLabelText('Name in English')).toHaveValue('Ajwa Dates');
    expect(screen.getByLabelText('Name in Bangla')).toHaveValue('আজওয়া খেজুর');
    expect(screen.getByLabelText('Slug (web address)')).toHaveValue('ajwa-dates');
    expect(screen.getByLabelText('Brand (optional)')).toHaveValue('Kalmi');
    expect(screen.getByLabelText('Description in English (optional)')).toHaveValue(
      'Soft and sweet.',
    );
    expect(screen.getByLabelText('Description in Bangla (optional)')).toHaveValue('মিষ্টি');
    expect(screen.getByLabelText('Category')).toHaveValue('c1');
    expect(screen.getByLabelText('Priced')).toHaveValue('WEIGHT');
    expect(screen.getByLabelText('Storage')).toHaveValue('FROZEN');
    expect(
      screen.getByLabelText('Perishable: must stay fresh, such as doi or fresh fruit'),
    ).toBeChecked();
    expect(screen.getByLabelText('Shelf life (hours)')).toHaveValue('72');
    expect(screen.getByLabelText('Furthest delivery (km, optional)')).toHaveValue('15');
  });

  it('does not rewrite the slug when the name changes', () => {
    renderWithIntl(<ProductForm categories={cats} product={detail()} />);

    type('Name in English', 'Completely Different Name');

    expect(screen.getByLabelText('Slug (web address)')).toHaveValue('ajwa-dates');
  });

  it('hides inactive categories except the one the product is in', () => {
    renderWithIntl(<ProductForm categories={cats} product={detail({ categoryId: 'c3' })} />);

    expect(options('Category')).toEqual(['Choose a category', 'Dates', 'Honey', 'Retired']);
    expect(screen.getByLabelText('Category')).toHaveValue('c3');
  });

  it('saves with the product id', async () => {
    vi.mocked(actions.updateProductAction).mockResolvedValue({ status: 'done', at: 1 });
    renderWithIntl(<ProductForm categories={cats} product={detail()} />);
    type('Brand (optional)', 'Ajwa Co');
    fireEvent.click(screen.getByRole('button', { name: 'Save details' }));

    await waitFor(() => expect(actions.updateProductAction).toHaveBeenCalled());
    expect(sent(actions.updateProductAction)).toMatchObject({
      productId: 'p1',
      slug: 'ajwa-dates',
      brand: 'Ajwa Co',
      categoryId: 'c1',
    });
    expect(actions.createProductAction).not.toHaveBeenCalled();
    expect(await screen.findByRole('status')).toHaveTextContent('Details saved.');
    expect(screen.queryByRole('button', { name: 'Create draft' })).toBeNull();
  });
});

describe('PublishControl', () => {
  it('disables Publish with a hint when there is no active variant', () => {
    renderWithIntl(<PublishControl productId="p1" status="DRAFT" activeVariants={0} />);

    const button = screen.getByRole('button', { name: 'Publish' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('Add a variant with a price before publishing.');
  });

  it('publishes a draft with an active variant', async () => {
    vi.mocked(actions.setPublishedAction).mockResolvedValue({ status: 'done', at: 1 });
    renderWithIntl(<PublishControl productId="p1" status="DRAFT" activeVariants={1} />);

    expect(screen.queryByText('Add a variant with a price before publishing.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

    await waitFor(() => expect(actions.setPublishedAction).toHaveBeenCalled());
    expect(sent(actions.setPublishedAction)).toEqual({ productId: 'p1', publish: 'true' });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Published. It is on sale in the shop.',
    );
  });

  it.each(['PUBLISHED', 'SCHEDULED'] as const)(
    'offers Unpublish for a %s product',
    async (status) => {
      vi.mocked(actions.setPublishedAction).mockResolvedValue({ status: 'done', at: 1 });
      renderWithIntl(<PublishControl productId="p1" status={status} activeVariants={0} />);

      expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
      expect(screen.queryByText('Add a variant with a price before publishing.')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Unpublish' }));

      await waitFor(() => expect(actions.setPublishedAction).toHaveBeenCalled());
      expect(sent(actions.setPublishedAction)).toEqual({ productId: 'p1', publish: 'false' });
      expect(await screen.findByRole('status')).toHaveTextContent(
        'Unpublished. It is hidden from the shop.',
      );
    },
  );

  it('offers Publish again for a switched-off product with a variant', () => {
    renderWithIntl(<PublishControl productId="p1" status="INACTIVE" activeVariants={2} />);

    expect(screen.getByRole('button', { name: 'Publish' })).toBeEnabled();
  });

  it('shows the API’s refusal', async () => {
    vi.mocked(actions.setPublishedAction).mockResolvedValue({
      status: 'error',
      message: 'Add an image first.',
      at: 1,
    });
    renderWithIntl(<PublishControl productId="p1" status="DRAFT" activeVariants={1} />);

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Add an image first.');
  });
});
