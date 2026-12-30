import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SHOP_DETAILS, type ShopDetails } from '../../../lib/policies/shopDetails';
import type { Policy } from '../../../lib/policies/types';
import { renderWithIntl } from '../../../test/intl';
import { ContactPage } from '../ContactPage';
import { policyLink } from '../policyLink';
import { PolicyPage } from '../PolicyPage';

const words = (title: string) => ({
  title,
  description: 'd',
  intro: 'In short.',
  sections: [
    { id: 'one', heading: `${title} one`, blocks: ['A paragraph.', ['First', 'Second']] },
    { id: 'two', heading: `${title} two`, blocks: [{ to: 'contact' as const, text: 'Write' }] },
  ],
});
const POLICY: Policy = {
  path: '/terms',
  updatedOn: '2026-12-30',
  text: { en: words('Terms'), bn: words('শর্ত') },
};
const NOTHING: ShopDetails = {
  phone: null,
  hasWhatsApp: false,
  email: null,
  hours: null,
  address: null,
  legalName: null,
  tradeLicence: null,
  dbid: null,
};

describe('PolicyPage', () => {
  it('draws paragraphs, lists and links under their headings, with the date', () => {
    renderWithIntl(<PolicyPage policy={POLICY} locale="en" />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Terms');
    const first = screen.getByRole('heading', { name: 'Terms one' }).parentElement!;
    expect(first).toHaveAttribute('id', 'one');
    expect(within(first).getByText('A paragraph.').tagName).toBe('P');
    expect(within(first).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Write' })).toHaveAttribute('href', '/en/contact');
    expect(screen.getByText('30 Dec 2026')).toHaveAttribute('datetime', '2026-12-30');
  });

  it('lists what is on the page, each leading to its section', () => {
    renderWithIntl(<PolicyPage policy={POLICY} locale="en" />);

    const contents = screen.getByRole('navigation', { name: 'On this page' });
    expect(
      within(contents)
        .getAllByRole('link')
        .map((a) => a.getAttribute('href')),
    ).toEqual(['#one', '#two']);
  });

  it('is in Bangla, digits too, on a Bangla page', () => {
    renderWithIntl(<PolicyPage policy={POLICY} locale="bn" />, 'bn');

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('শর্ত');
    expect(screen.getByText(/৩০.*২০২৬/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Write' })).toHaveAttribute('href', '/bn/contact');
  });
});

describe('ContactPage', () => {
  it('says the details are coming while there is no way to reach the shop', () => {
    renderWithIntl(
      <ContactPage details={{ ...NOTHING, hours: { en: '9 to 5', bn: '৯' } }} locale="en" />,
    );

    expect(screen.getByText(/will be here before we open/)).toBeInTheDocument();
    expect(screen.queryByText('9 to 5')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Business details' })).toBeNull();
  });

  it('offers what is known, ready to press', () => {
    renderWithIntl(
      <ContactPage
        details={{
          ...NOTHING,
          phone: '01712345678',
          hasWhatsApp: true,
          email: 'help@example.test',
          hours: { en: '9 am to 9 pm', bn: 'সকাল ৯টা' },
          address: { en: 'House 1, Dhaka', bn: 'ঢাকা' },
          legalName: { en: 'Example Traders', bn: 'উদাহরণ' },
          dbid: '123',
        }}
        locale="en"
      />,
    );

    expect(screen.queryByText(/will be here before we open/)).toBeNull();
    const [call, chat] = screen.getAllByRole('link', { name: '01712345678' });
    expect(call).toHaveAttribute('href', 'tel:+8801712345678');
    expect(chat).toHaveAttribute('href', 'https://wa.me/8801712345678');
    expect(screen.getByRole('link', { name: 'help@example.test' })).toHaveAttribute(
      'href',
      'mailto:help@example.test',
    );
    expect(screen.getByText('9 am to 9 pm')).toBeInTheDocument();
    expect(screen.getByText('House 1, Dhaka')).toBeInTheDocument();
    expect(screen.getByText('Example Traders')).toBeInTheDocument();
    expect(screen.getByText('Digital business ID (DBID)')).toBeInTheDocument();
    expect(screen.queryByText('Trade licence')).toBeNull();
  });

  it('offers the shop’s own mailbox today, in place of the promise', () => {
    renderWithIntl(<ContactPage details={SHOP_DETAILS} locale="bn" />, 'bn');

    expect(screen.getByRole('link', { name: 'support@barakahstore.org' })).toHaveAttribute(
      'href',
      'mailto:support@barakahstore.org',
    );
    expect(screen.queryByText(/দোকান সাজানোর কাজ চলছে/)).toBeNull();
  });

  it('keeps WhatsApp out when the number is not on it', () => {
    renderWithIntl(<ContactPage details={{ ...NOTHING, phone: '01712345678' }} locale="en" />);

    expect(screen.getAllByRole('link', { name: '01712345678' })).toHaveLength(1);
    expect(screen.queryByText('WhatsApp')).toBeNull();
  });

  it('leads to what a shopper can do without waiting', () => {
    renderWithIntl(<ContactPage details={NOTHING} locale="bn" />, 'bn');

    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/bn/account/orders', '/bn/account/orders', '/bn/refunds']);
  });
});

describe('policyLink', () => {
  it('opens beside the form, and says so', () => {
    renderWithIntl(<p>{policyLink('/terms')('terms')}</p>);

    const link = screen.getByRole('link', { name: 'terms (opens in a new tab)' });
    expect(link).toHaveAttribute('href', '/en/terms');
    expect(link).toHaveAttribute('target', '_blank');
  });
});
