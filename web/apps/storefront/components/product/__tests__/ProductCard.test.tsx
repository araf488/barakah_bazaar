import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { product } from '../../../test/fixtures';
import { renderWithIntl } from '../../../test/intl';
import { restoreLivePages, setLivePages } from '../../../test/livePages';
import { ProductCard } from '../ProductCard';

describe('ProductCard', () => {
  afterEach(() => restoreLivePages());

  it('shows the name in the reader’s language and the cheapest price', () => {
    renderWithIntl(<ProductCard product={product()} />, 'bn');

    expect(screen.getByRole('heading', { name: 'আজওয়া খেজুর' })).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveTextContent('৳১,২৫০.০০');
    expect(screen.getByRole('link')).not.toHaveTextContent('থেকে');
  });

  it.each([
    ['en' as const, 'from ৳1,250.00'],
    ['bn' as const, '৳১,২৫০.০০ থেকে'],
  ])('says "from" where there is a choice of sizes (%s)', (locale, text) => {
    renderWithIntl(<ProductCard product={product({ sizeCount: 2 })} />, locale);
    expect(screen.getByRole('link')).toHaveTextContent(text);
  });

  it('shows what a reduced product saves, and its usual price struck out', () => {
    const reduced = { topSavingPercent: 20, fromCompareAtPricePoysha: 156250 };
    const { container } = renderWithIntl(<ProductCard product={product(reduced)} />);

    expect(screen.getByText('20% off')).toBeInTheDocument();
    expect(container.querySelector('s')).toHaveTextContent('Usual price ৳1,562.50');
  });

  it('still opens on a list answer from before offers existed', () => {
    const old = { ...product() } as Partial<ReturnType<typeof product>>;
    delete old.fromCompareAtPricePoysha;
    delete old.topSavingPercent;
    const { container } = renderWithIntl(
      <ProductCard product={old as ReturnType<typeof product>} />,
    );

    expect(screen.getByRole('link')).toHaveTextContent('৳1,250.00');
    expect(container.querySelector('s')).toBeNull();
  });

  it('says "up to" when sizes may save different amounts, and strikes nothing it need not', () => {
    const { container } = renderWithIntl(
      <ProductCard product={product({ topSavingPercent: 20, sizeCount: 3 })} />,
      'bn',
    );

    expect(screen.getByText('২০% পর্যন্ত ছাড়')).toBeInTheDocument();
    expect(container.querySelector('s')).toBeNull();
  });

  it('marks a sold-out product instead of its offer, and gives it no "+"', () => {
    renderWithIntl(<ProductCard product={product({ inStock: false, topSavingPercent: 20 })} />);

    expect(screen.getByText('Sold out')).toBeInTheDocument();
    expect(screen.queryByText('20% off')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/en/p/ajwa-dates');
  });

  it('still lets a sold-out product be taken out of the cart', () => {
    const line = {
      key: 'v1',
      slug: 'ajwa-dates',
      nameEn: 'Ajwa Dates',
      nameBn: '',
      variantLabel: '500g',
      imageUrl: null,
      quantity: 1,
      unitPricePoysha: 125000,
      lineTotalPoysha: 125000,
      priceChanged: false,
      onlyLeft: 0,
      unavailable: false,
    };
    renderWithIntl(<ProductCard product={product({ inStock: false })} cartLines={[line]} />);

    expect(screen.getByRole('button', { name: 'One fewer Ajwa Dates' })).toBeInTheDocument();
  });

  it('links to the product page once it exists', () => {
    setLivePages(['product']);
    renderWithIntl(<ProductCard product={product()} />);

    expect(screen.getByRole('link')).toHaveAttribute('href', '/en/p/ajwa-dates');
  });

  it('is not a link while product pages do not exist', () => {
    setLivePages([]);
    renderWithIntl(<ProductCard product={product()} />);

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it.each([
    ['CHILLED', 'Chilled'],
    ['FROZEN', 'Frozen'],
    ['AMBIENT', 'Perishable'],
  ] as const)('badges a perishable stored %s as “%s”', (storageType, label) => {
    renderWithIntl(
      <ProductCard product={product({ handling: { isPerishable: true, storageType } })} />,
    );

    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it('carries no badge for a shelf-stable product', () => {
    renderWithIntl(<ProductCard product={product()} />);

    expect(screen.queryByText(/Chilled|Frozen|Perishable/)).not.toBeInTheDocument();
  });

  it('shows no stars until the product has been rated', () => {
    renderWithIntl(<ProductCard product={product({ rating: { average: null, count: 0 } })} />);

    expect(screen.queryByText(/Rated/)).not.toBeInTheDocument();
  });

  it('shows the average and review count once rated, read out in full', () => {
    renderWithIntl(<ProductCard product={product({ rating: { average: 4.5, count: 12 } })} />);

    expect(screen.getByText('4.5 (12)')).toBeInTheDocument();
    expect(screen.getByText('Rated 4.5 out of 5 from 12 reviews')).toBeInTheDocument();
  });

  it('reserves the image’s space and keeps it out of the accessible name', () => {
    const { container } = renderWithIntl(<ProductCard product={product()} />);
    const img = container.querySelector('img');

    expect(img).toHaveAttribute('alt', '');
    expect(img).toHaveAttribute('width', '400');
    expect(img).toHaveAttribute('height', '400');
  });

  it('writes the rating in Bengali digits on a Bangla page', () => {
    renderWithIntl(
      <ProductCard product={product({ rating: { average: 4.5, count: 12 } })} />,
      'bn',
    );
    expect(screen.getByText('৪.৫ (১২)')).toBeInTheDocument();
  });
});
