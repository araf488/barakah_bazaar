import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../../test/intl';
import { category, detail, image, variant } from './fixtures';

vi.mock('../../../../lib/admin/catalog/actions', () => ({
  createProductAction: vi.fn(),
  updateProductAction: vi.fn(),
  setPublishedAction: vi.fn(),
  saveVariantAction: vi.fn(),
  imageAction: vi.fn(),
  registerImageAction: vi.fn(),
  requestUploadAction: vi.fn(),
}));

const { ProductEditView } = await import('../ProductEditView');

const cats = [category()];

describe('ProductEditView', () => {
  it('heads the page with both names, the status and a way back', () => {
    renderWithIntl(<ProductEditView product={detail()} categories={cats} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Ajwa Dates' })).toBeInTheDocument();
    expect(screen.getByText('আজওয়া খেজুর', { selector: 'p' })).toHaveAttribute('lang', 'bn');
    expect(screen.getByText('Draft')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All products' })).toHaveAttribute(
      'href',
      '/admin/catalog',
    );
    expect(screen.getByText('Last changed 8 Dec, 11:30 am')).toBeInTheDocument();
  });

  it('has the details, variants and pictures sections', () => {
    renderWithIntl(<ProductEditView product={detail()} categories={cats} />);

    for (const name of ['Details', 'Variants', 'Pictures']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'Save details' })).toBeInTheDocument();
  });

  it('links a live product to its page in the shop, opening a new tab', () => {
    renderWithIntl(<ProductEditView product={detail({ status: 'PUBLISHED' })} categories={cats} />);

    const link = screen.getByRole('link', { name: 'View in the shop' });
    expect(link).toHaveAttribute('href', expect.stringContaining('ajwa-dates'));
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener');
    expect(screen.getByRole('button', { name: 'Unpublish' })).toBeInTheDocument();
  });

  it.each(['DRAFT', 'SCHEDULED', 'INACTIVE'] as const)(
    'has no shop link for a %s product',
    (status) => {
      renderWithIntl(<ProductEditView product={detail({ status })} categories={cats} />);

      expect(screen.queryByRole('link', { name: 'View in the shop' })).toBeNull();
    },
  );

  it('lets a draft with an active variant be published', () => {
    renderWithIntl(<ProductEditView product={detail()} categories={cats} />);

    expect(screen.getByRole('button', { name: 'Publish' })).toBeEnabled();
  });

  it('blocks publishing when every variant is switched off', () => {
    renderWithIntl(
      <ProductEditView
        product={detail({ variants: [variant({ isActive: false })] })}
        categories={cats}
      />,
    );

    expect(screen.getByRole('button', { name: 'Publish' })).toBeDisabled();
    expect(screen.getByText('Add a variant with a price before publishing.')).toBeInTheDocument();
  });

  it('blocks publishing a product with no variants', () => {
    renderWithIntl(<ProductEditView product={detail({ variants: [] })} categories={cats} />);

    expect(screen.getByRole('button', { name: 'Publish' })).toBeDisabled();
  });

  it('shows the product’s pictures', () => {
    renderWithIntl(<ProductEditView product={detail({ images: [image()] })} categories={cats} />);

    const pictures = screen.getByRole('heading', { name: 'Pictures' }).closest('section')!;
    expect(within(pictures).getByRole('img', { name: 'Front of the pack' })).toBeInTheDocument();
  });
});
