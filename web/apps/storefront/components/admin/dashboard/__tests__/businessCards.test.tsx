import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { CatalogReport } from '../../../../lib/admin/dashboard/api';
import {
  catalog,
  customers,
  metric,
  newCustomer,
  NOW,
  profit,
  promotions,
  sales,
} from './fixtures';

vi.mock('../../../../lib/admin/dashboard/api', () => ({
  getSales: vi.fn(),
  getCatalogReport: vi.fn(),
  getPromotionReport: vi.fn(),
  getCustomerReport: vi.fn(),
  getProfit: vi.fn(),
  getNewCustomers: vi.fn(),
}));

const { CatalogCards } = await import('../BusinessSections');
const { CustomersCard } = await import('../CustomersCard');
const { NewCustomersCard } = await import('../NewCustomersCard');
const { ProfitCard } = await import('../ProfitCard');
const { PromotionsCard } = await import('../PromotionsCard');

const drawCatalog = (overrides: Partial<CatalogReport> = {}) =>
  render(<CatalogCards report={catalog(overrides)} />);
const card = (name: string) => within(screen.getByRole('region', { name }));
const rows = (name: string) =>
  card(name)
    .getAllByRole('listitem')
    .map((row) => row.textContent);
const weekly = { ...sales().period, range: '7d' as const };

describe('best sellers', () => {
  it('gives each product its sales, its units and the change, and opens the product', () => {
    drawCatalog();

    expect(rows('Best sellers')).toEqual([
      'Ajwa Dates12 units, 8 before৳14,400Up 50% from ৳9,600',
      'Sundarban Honey1 unit, 0 before৳850None before',
    ]);
    expect(card('Best sellers').getByRole('link', { name: /Ajwa Dates/ })).toHaveAttribute(
      'href',
      '/admin/catalog/p-ajwa',
    );
  });

  it('says its figures are before discounts and partial refunds', () => {
    drawCatalog();
    expect(
      card('Best sellers').getByText('By sales, before order discounts and partial refunds.'),
    ).toBeInTheDocument();
  });

  it('says when nothing sold, in the words of the period', () => {
    drawCatalog({ topProducts: [], categories: [], period: weekly });
    expect(card('Best sellers').getByText('Nothing sold in the last 7 days.')).toBeInTheDocument();
    expect(
      card('Top categories').getByText('Nothing sold in the last 7 days.'),
    ).toBeInTheDocument();
  });
});

it('measures each category against the largest', () => {
  drawCatalog();
  expect(rows('Top categories')).toEqual(['Dates৳14,400', 'Honey৳3,600']);
  const bars = document.querySelectorAll<HTMLElement>('[data-mark="bar"]');
  expect([...bars].map((bar) => bar.style.width)).toEqual(['100%', '25%']);
});

describe('not selling', () => {
  it('gives the stock of each product and opens it', () => {
    drawCatalog();
    expect(rows('Not selling')).toEqual(['Pabna Ghee1,240 in stock']);
    expect(card('Not selling').getByRole('link')).toHaveAttribute('href', '/admin/catalog/p-ghee');
    expect(card('Not selling').queryByText(/Showing/)).not.toBeInTheDocument();
  });

  it('says its 30 days do not follow the picker', () => {
    drawCatalog({ period: weekly });
    expect(
      card('Not selling').getByText(/none sold in the last 30 days, whatever period is chosen/),
    ).toBeInTheDocument();
  });

  it('says how many more there are', () => {
    drawCatalog({
      notSelling: { total: 14, items: [{ productId: 'p-1', name: 'Ghee', available: 3 }] },
    });
    expect(card('Not selling').getByText('Showing 1 of 14')).toBeInTheDocument();
  });

  it('says when nothing is left unsold', () => {
    drawCatalog({ notSelling: { total: 0, items: [] } });
    expect(
      card('Not selling').getByText('No product in stock has gone 30 days without a sale.'),
    ).toBeInTheDocument();
  });
});

describe('ratings', () => {
  it('gives the average and names the low ones', () => {
    drawCatalog();

    expect(card('Ratings').getByText(/out of 5/)).toHaveTextContent(
      '4.3 out of 5, from 12 published reviews',
    );
    expect(rows('Ratings')).toEqual(['Pabna GheeLeaking jar1 star', 'Ajwa Dates2 stars']);
    expect(card('Ratings').getByRole('link', { name: 'View published reviews' })).toHaveAttribute(
      'href',
      '/admin/reviews?status=PUBLISHED',
    );
  });

  it('says when none were low', () => {
    drawCatalog({ ratings: { average: 5, count: 1, low: [] } });
    expect(card('Ratings').getByText('None had fewer than 3 stars.')).toBeInTheDocument();
    expect(card('Ratings').getByText(/from 1 published review$/)).toBeInTheDocument();
  });

  it('shows no average, rather than 0, when there were no reviews', () => {
    drawCatalog({ ratings: { average: null, count: 0, low: [] } });
    expect(
      card('Ratings').getByText('No published reviews in the last 30 days.'),
    ).toBeInTheDocument();
    expect(card('Ratings').queryByText(/out of 5/)).not.toBeInTheDocument();
  });
});

describe('promo codes', () => {
  it('gives each used code its orders, sales and discount, and opens it', () => {
    render(<PromotionsCard report={promotions()} />);

    expect(screen.getByText('3 codes running, 1 ending within 7 days')).toBeInTheDocument();
    expect(screen.getByText(/^Most used first\./)).toBeInTheDocument();
    expect(screen.getByRole('listitem')).toHaveTextContent(
      'EID107 orders৳12,300৳700 discount given',
    );
    expect(screen.getByRole('link', { name: /EID10/ })).toHaveAttribute(
      'href',
      '/admin/promotions/promo-1',
    );
    expect(screen.getByRole('link', { name: 'View all codes' })).toHaveAttribute(
      'href',
      '/admin/promotions',
    );
  });

  it('leaves out codes ending soon when there are none', () => {
    render(<PromotionsCard report={promotions({ running: 1, endingSoon: 0 })} />);
    expect(screen.getByText('1 code running')).toBeInTheDocument();
  });

  it('says when no code runs and none was used', () => {
    render(<PromotionsCard report={promotions({ running: 0, endingSoon: 0, top: [] })} />);
    expect(screen.getByText('No code is running.')).toBeInTheDocument();
    expect(screen.getByText('No codes were used in the last 30 days.')).toBeInTheDocument();
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });
});

describe('who is ordering', () => {
  it('splits first orders from returning customers', () => {
    render(<CustomersCard report={customers()} />);
    expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      'First order75%3 customers',
      'Ordered before25%1 customer',
    ]);
  });

  it('gives the abandoned carts and their own period', () => {
    render(<CustomersCard report={customers()} />);
    expect(screen.getByText('2 carts worth ৳3,450')).toBeInTheDocument();
    expect(
      screen.getByText('Untouched for 1 to 7 days with no order since, whatever period is chosen.'),
    ).toBeInTheDocument();
  });

  it('shows no share, rather than 0%, when nobody ordered', () => {
    render(
      <CustomersCard
        report={customers({
          firstTime: 0,
          returning: 0,
          repeatRate: null,
          abandonedCarts: { count: 0, valuePoysha: 0 },
        })}
      />,
    );
    expect(screen.getByText('Nobody has ordered in the last 30 days.')).toBeInTheDocument();
    expect(screen.getByText('None right now.')).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });
});

describe('newest customers', () => {
  it('names each, when they joined and what they have verified', () => {
    render(
      <NewCustomersCard
        now={NOW}
        items={[
          newCustomer(),
          newCustomer({ id: 'u-8', fullName: null, emailVerified: false, phoneVerified: true }),
        ]}
      />,
    );
    expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      expect.stringMatching(/^Nusrat JahanEmail verified, phone not verifiedJoined .*2/),
      expect.stringMatching(/^No name givenEmail not verified, phone verifiedJoined /),
    ]);
    expect(screen.getByRole('link', { name: 'No name given' })).toHaveAttribute(
      'href',
      '/admin/customers/u-8',
    );
  });

  it('says when there are none', () => {
    render(<NewCustomersCard now={NOW} items={[]} />);
    expect(screen.getByText('No customers have signed up yet.')).toBeInTheDocument();
  });
});

describe('profit', () => {
  const line = (label: string) => screen.getByText(label).nextElementSibling?.textContent;

  it('takes the purchase cost off what the items brought in', () => {
    render(<ProfitCard report={profit()} />);
    expect(line('Items delivered')).toBe('৳12,000');
    expect(line('Purchase cost')).toBe('-৳7,500');
    expect(line('Estimated profit')).toBe('৳4,500');
  });

  it('says how much of the cost is missing, and which way that errs', () => {
    render(<ProfitCard report={profit()} />);
    expect(
      screen.getByText(
        'Estimate: 62.5% of units have a purchase cost. The rest count as free here, so the real profit is lower.',
      ),
    ).toBeInTheDocument();
  });

  it('says what it leaves out', () => {
    render(<ProfitCard report={profit({ coveragePercent: 100 })} />);
    expect(
      screen.getByText('The purchase cost of every unit delivered is known.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Delivery fees, spoiled stock and running costs are left out/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/real profit is lower/)).not.toBeInTheDocument();
  });

  it('calls a loss a loss', () => {
    render(<ProfitCard report={profit({ revenuePoysha: 700_000, profitPoysha: -50_000 })} />);
    expect(line('Estimated loss')).toBe('-৳500');
    expect(screen.queryByText('Estimated profit')).not.toBeInTheDocument();
  });

  it('gives no figure when no cost is known, and says how to get one', () => {
    render(
      <ProfitCard
        report={profit({ costPoysha: 0, profitPoysha: 1_200_000, coveragePercent: 0 })}
      />,
    );
    expect(
      screen.getByText(
        'None of the units delivered has a purchase cost. Add one when receiving stock to see profit here.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/৳/)).not.toBeInTheDocument();
  });

  it('says when nothing was delivered', () => {
    render(<ProfitCard report={profit({ coveragePercent: null })} />);
    expect(screen.getByText('No orders were delivered in the last 30 days.')).toBeInTheDocument();
    expect(screen.queryByText(/৳/)).not.toBeInTheDocument();
  });
});

it('keeps a fall in sales as a fall', () => {
  drawCatalog({
    topProducts: [
      {
        productId: 'p-1',
        name: 'Ghee',
        units: metric(1, 4, -75),
        salesPoysha: metric(10_000, 40_000, -75),
      },
    ],
  });
  expect(rows('Best sellers')).toEqual(['Ghee1 unit, 4 before৳100Down 75% from ৳400']);
});
