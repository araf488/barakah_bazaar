import { describe, expect, it } from 'vitest';

import { DEVICE_COOKIE_MAX_AGE_SECONDS } from '../../auth/cookies';
import { GUEST_CART_MAX_AGE_SECONDS } from '../../cart/guestCart';
import { CONTACT_COPY } from '../contact';
import { PRIVACY_POLICY } from '../privacy';
import { REFUND_POLICY } from '../refunds';
import { SHOP_DETAILS } from '../shopDetails';
import { TERMS } from '../terms';
import type { Policy, PolicyBlock, PolicySection } from '../types';

const DAY_SECONDS = 24 * 60 * 60;
const POLICIES: Array<[string, Policy]> = [
  ['/privacy', PRIVACY_POLICY],
  ['/terms', TERMS],
  ['/refunds', REFUND_POLICY],
];

const wordsOf = (block: PolicyBlock): string => {
  if (typeof block === 'string') return block;
  return 'to' in block ? block.text : block.join(' ');
};
const shapeOf = (block: PolicyBlock): string => {
  if (typeof block === 'string') return 'text';
  return 'to' in block ? `link:${block.to}` : `list:${block.length}`;
};
const sectionWords = ({ heading, blocks }: PolicySection) =>
  [heading, ...blocks.map(wordsOf)].join(' ');
/** The numbers in a text, Bangla digits read as Latin ones. */
const numbersIn = (text: string) =>
  text.replace(/[০-৯]/g, (digit) => String('০১২৩৪৫৬৭৮৯'.indexOf(digit))).match(/\d+/g) ?? [];

describe.each(POLICIES)('the policy at %s', (path, policy) => {
  const { en, bn } = policy.text;

  it('has its own address and a real date', () => {
    expect(policy.path).toBe(path);
    expect(new Date(policy.updatedOn).toISOString().slice(0, 10)).toBe(policy.updatedOn);
  });

  it('has the same sections, lists and links in both languages', () => {
    const outline = (sections: readonly PolicySection[]) =>
      sections.map(({ id, blocks }) => [id, blocks.map(shapeOf)]);
    expect(outline(bn.sections)).toEqual(outline(en.sections));
    expect(new Set(en.sections.map(({ id }) => id)).size).toBe(en.sections.length);
  });

  it('promises the same numbers in both languages', () => {
    const numbers = (sections: readonly PolicySection[]) =>
      sections.map((section) => [section.id, [...numbersIn(sectionWords(section))].sort()]);
    expect(numbers(bn.sections)).toEqual(numbers(en.sections));
  });

  it('writes Bangla with Bangla digits, and uses no em dash', () => {
    expect(bn.sections.map(sectionWords).join(' ')).not.toMatch(/\d/);
    expect(JSON.stringify(policy)).not.toContain('\u2014');
  });
});

describe('what the policies say about the shop', () => {
  const section = (policy: Policy, id: string) =>
    sectionWords(policy.text.en.sections.find((one) => one.id === id)!);

  it('gives the cookies the lives they have', () => {
    const cookies = section(PRIVACY_POLICY, 'cookies');
    expect(cookies).toContain(`for ${GUEST_CART_MAX_AGE_SECONDS / DAY_SECONDS} days`);
    expect(cookies).toContain(`up to ${DEVICE_COOKIE_MAX_AGE_SECONDS / DAY_SECONDS} days`);
  });

  it('names the button a customer cancels with, as the order page does', async () => {
    const [en, bn] = await Promise.all([
      import('../../../messages/en.json'),
      import('../../../messages/bn.json'),
    ]);
    expect(section(REFUND_POLICY, 'cancelling')).toContain(`“${en.orders.cancel.open}”`);
    expect(sectionWords(REFUND_POLICY.text.bn.sections[0]!)).toContain(
      `“${bn.orders.cancel.open}”`,
    );
  });
});

describe('the contact page’s words', () => {
  it('say as much in both languages, without an em dash', () => {
    expect(CONTACT_COPY.bn.complaintList).toHaveLength(CONTACT_COPY.en.complaintList.length);
    expect(Object.keys(CONTACT_COPY.bn)).toEqual(Object.keys(CONTACT_COPY.en));
    expect(JSON.stringify(CONTACT_COPY)).not.toContain('\u2014');
  });
});

describe('the shop’s details', () => {
  it('are in the form the links are built from, once they are given', () => {
    expect(SHOP_DETAILS.phone ?? '01712345678').toMatch(/^0\d{9,10}$/);
    expect(SHOP_DETAILS.email ?? 'a@b.test').toMatch(/^[^\s@]+@[^\s@]+$/);
  });
});
