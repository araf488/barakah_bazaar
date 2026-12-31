import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithIntl } from '../../../test/intl';
import { BuyingFacts } from '../BuyingFacts';

const DHAKA = {
  nameEn: 'Dhaka city',
  nameBn: 'ঢাকা শহর',
  feePoysha: 6000,
  freeAbovePoysha: 150000,
};
const ELSEWHERE = { nameEn: 'Elsewhere', nameBn: null, feePoysha: 12000, freeAbovePoysha: null };

const show = (
  overrides: Partial<Parameters<typeof BuyingFacts>[0]> = {},
  locale: 'bn' | 'en' = 'en',
) =>
  renderWithIntl(
    <BuyingFacts
      rates={[DHAKA, ELSEWHERE]}
      takesOnline={false}
      isPerishable={false}
      {...overrides}
    />,
    locale,
  );

describe('BuyingFacts', () => {
  it('starts from the lowest delivery fee and lists each area’s own', () => {
    show();

    expect(screen.getByText('Delivery from ৳60.00')).toBeInTheDocument();
    expect(screen.getByText('Dhaka city').closest('li')).toHaveTextContent(
      'Dhaka city৳60.00Free from ৳1,500.00',
    );
    expect(screen.getByText('Elsewhere').closest('li')).toHaveTextContent('Elsewhere৳120.00');
  });

  it('names one fee when every area costs the same, and "Free" where it is', () => {
    show({ rates: [{ ...DHAKA, feePoysha: 0 }] });

    expect(screen.getByText('Delivery ৳0.00')).toBeInTheDocument();
    expect(screen.getByText('Dhaka city').closest('li')).toHaveTextContent('Dhaka cityFree');
    expect(screen.queryByText(/Free from/)).not.toBeInTheDocument();
  });

  it('says nothing about the cost when it could not be read', () => {
    show({ rates: [] });

    expect(screen.queryByText(/Delivery/)).not.toBeInTheDocument();
    expect(screen.getByText('Pay the rider in cash when it arrives.')).toBeInTheDocument();
  });

  it('offers online payment only while the shop takes it', () => {
    show({ takesOnline: true });
    expect(
      screen.getByText('Pay the rider in cash, or online when you order.'),
    ).toBeInTheDocument();
  });

  it.each([
    [false, 'en' as const, /within 3 days/],
    [true, 'en' as const, /within 24 hours/],
    [false, 'bn' as const, /৩ দিনের মধ্যে/],
    [true, 'bn' as const, /২৪ ঘণ্টার মধ্যে/],
  ])(
    'gives the policy’s time to report a problem (perishable: %s, %s)',
    (isPerishable, locale, time) => {
      show({ isPerishable }, locale);

      expect(screen.getByText(time)).toBeInTheDocument();
      expect(screen.getByRole('link')).toHaveAttribute('href', `/${locale}/refunds`);
    },
  );
});
