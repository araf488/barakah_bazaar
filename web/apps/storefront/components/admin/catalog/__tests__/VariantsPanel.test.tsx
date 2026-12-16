import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../../test/intl';
import { detail, variant } from './fixtures';

vi.mock('../../../../lib/admin/catalog/actions', () => ({ saveVariantAction: vi.fn() }));

const actions = await import('../../../../lib/admin/catalog/actions');
const { VariantForm } = await import('../VariantForm');
const { VariantsPanel } = await import('../VariantsPanel');

const sent = (call = 0) =>
  Object.fromEntries(
    vi.mocked(actions.saveVariantAction as (p: unknown, f: FormData) => unknown).mock.calls[
      call
    ]![1] as FormData,
  );
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => vi.clearAllMocks());

describe('VariantForm, new variant', () => {
  const fillIn = () => {
    type('SKU', 'AJW-1000');
    type('Unit label', '1kg');
    type('Name in English', '1kg pack');
    type('Name in Bangla', '১ কেজি');
    type('Price (taka)', '2400.50');
    type('Original price (taka, optional)', '2600');
  };

  it('sends the typed taka with the product’s id and pricing mode', async () => {
    vi.mocked(actions.saveVariantAction).mockResolvedValue({ status: 'done', at: 1 });
    renderWithIntl(<VariantForm productId="p1" pricingMode="UNIT" />);
    fillIn();
    type('Weight (grams, optional)', '1000');
    fireEvent.click(screen.getByRole('button', { name: 'Add variant' }));

    await waitFor(() => expect(actions.saveVariantAction).toHaveBeenCalled());
    expect(sent()).toEqual({
      productId: 'p1',
      productPricingMode: 'UNIT',
      sku: 'AJW-1000',
      unitLabel: '1kg',
      nameEn: '1kg pack',
      nameBn: '১ কেজি',
      price: '2400.50',
      compareAt: '2600',
      weightGrams: '1000',
    });
  });

  it('empties itself once the variant is added, ready for the next', async () => {
    vi.mocked(actions.saveVariantAction).mockResolvedValue({ status: 'done', at: 1 });
    renderWithIntl(<VariantForm productId="p1" pricingMode="UNIT" />);
    fillIn();
    fireEvent.click(screen.getByRole('button', { name: 'Add variant' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Variant added.');
    await waitFor(() => expect(screen.getByLabelText('SKU')).toHaveValue(''));
    expect(screen.getByLabelText('Price (taka)')).toHaveValue('');
    expect(screen.getByLabelText('Name in English')).toHaveValue('');
  });

  it('keeps what was typed after a refusal', async () => {
    vi.mocked(actions.saveVariantAction).mockResolvedValue({
      status: 'error',
      message: 'That SKU is already used.',
      at: 1,
    });
    renderWithIntl(<VariantForm productId="p1" pricingMode="UNIT" />);
    fillIn();
    fireEvent.click(screen.getByRole('button', { name: 'Add variant' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('That SKU is already used.');
    expect(screen.getByLabelText('SKU')).toHaveValue('AJW-1000');
    expect(screen.getByLabelText('Price (taka)')).toHaveValue('2400.50');
  });

  it('asks for the weight when the product is priced by weight', () => {
    renderWithIntl(<VariantForm productId="p1" pricingMode="WEIGHT" />);

    expect(screen.getByLabelText('Weight (grams)')).toBeRequired();
    expect(screen.queryByLabelText('Weight (grams, optional)')).toBeNull();
  });

  it('makes the weight optional when priced by the item', () => {
    renderWithIntl(<VariantForm productId="p1" pricingMode="UNIT" />);

    expect(screen.getByLabelText('Weight (grams, optional)')).not.toBeRequired();
  });
});

describe('VariantForm, existing variant', () => {
  const existing = variant({
    id: 'v7',
    pricePoysha: 12550,
    compareAtPricePoysha: 15000,
    weightGrams: 500,
  });

  it('starts from the saved values, with prices back in taka', () => {
    renderWithIntl(<VariantForm productId="p1" pricingMode="UNIT" variant={existing} />);

    expect(screen.getByLabelText('SKU')).toHaveValue('AJW-500');
    expect(screen.getByLabelText('Unit label')).toHaveValue('500g');
    expect(screen.getByLabelText('Price (taka)')).toHaveValue('125.50');
    expect(screen.getByLabelText('Original price (taka, optional)')).toHaveValue('150.00');
    expect(screen.getByLabelText('Weight (grams, optional)')).toHaveValue('500');
  });

  it('leaves the original price empty when there is none', () => {
    renderWithIntl(
      <VariantForm
        productId="p1"
        pricingMode="UNIT"
        variant={variant({ compareAtPricePoysha: null })}
      />,
    );

    expect(screen.getByLabelText('Original price (taka, optional)')).toHaveValue('');
  });

  it('saves with the variant id and keeps its values', async () => {
    vi.mocked(actions.saveVariantAction).mockResolvedValue({ status: 'done', at: 1 });
    renderWithIntl(<VariantForm productId="p1" pricingMode="UNIT" variant={existing} />);
    type('Price (taka)', '130');
    fireEvent.click(screen.getByRole('button', { name: 'Save variant' }));

    await waitFor(() => expect(actions.saveVariantAction).toHaveBeenCalled());
    expect(sent()).toMatchObject({ variantId: 'v7', productId: 'p1', price: '130' });
    expect(await screen.findByRole('status')).toHaveTextContent('Variant saved.');
    expect(screen.getByLabelText('Price (taka)')).toHaveValue('130');
  });
});

describe('VariantsPanel', () => {
  it('lists each variant with its price, SKU and unit, and flags the default and switched-off ones', () => {
    renderWithIntl(
      <VariantsPanel
        product={detail({
          variants: [
            variant({ id: 'v1', nameEn: '500g pack', isDefault: true }),
            variant({
              id: 'v2',
              nameEn: '1kg pack',
              sku: 'AJW-1000',
              unitLabel: '1kg',
              pricePoysha: 24000,
              compareAtPricePoysha: 26000,
              isDefault: false,
              isActive: false,
            }),
          ],
        })}
      />,
    );

    const first = screen.getByText('500g pack').closest('li')!;
    expect(within(first).getByText('Default')).toBeInTheDocument();
    expect(within(first).queryByText('Switched off')).toBeNull();
    expect(within(first).getByText('৳125.50')).toBeInTheDocument();
    expect(within(first).getByText('AJW-500 · 500g')).toBeInTheDocument();

    const second = screen.getByText('1kg pack').closest('li')!;
    expect(within(second).getByText('Switched off')).toBeInTheDocument();
    expect(within(second).queryByText('Default')).toBeNull();
    expect(within(second).getByText('৳240.00')).toBeInTheDocument();
    expect(within(second).getByText('৳260.00')).toHaveClass('line-through');
    expect(within(second).getByText('AJW-1000 · 1kg')).toBeInTheDocument();
  });

  it('names each variant’s edit control', () => {
    const { container } = renderWithIntl(<VariantsPanel product={detail()} />);

    expect(container.querySelector('summary')).toHaveAttribute('aria-label', 'Edit 500g pack');
  });

  it('says there are no variants and still offers the add form', () => {
    renderWithIntl(<VariantsPanel product={detail({ variants: [] })} />);

    expect(screen.getByText('No variants yet. Add the first one below.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Add a variant' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add variant' })).toBeInTheDocument();
  });

  it('adds a variant to the right product, in its pricing mode', async () => {
    vi.mocked(actions.saveVariantAction).mockResolvedValue({ status: 'done', at: 1 });
    renderWithIntl(
      <VariantsPanel product={detail({ id: 'p9', pricingMode: 'WEIGHT', variants: [] })} />,
    );
    type('SKU', 'S');
    fireEvent.click(screen.getByRole('button', { name: 'Add variant' }));

    await waitFor(() => expect(actions.saveVariantAction).toHaveBeenCalled());
    expect(sent()).toMatchObject({ productId: 'p9', productPricingMode: 'WEIGHT' });
    expect(sent()).not.toHaveProperty('variantId');
  });
});
