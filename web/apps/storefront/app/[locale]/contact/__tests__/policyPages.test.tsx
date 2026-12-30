import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(async () => (key: string) => key),
}));

const contact = await import('../page');
const privacy = await import('../../privacy/page');
const terms = await import('../../terms/page');
const refunds = await import('../../refunds/page');
const { ContactPage } = await import('../../../../components/policies/ContactPage');
const { PolicyPage } = await import('../../../../components/policies/PolicyPage');

const at = (locale: string) => ({ params: Promise.resolve({ locale }) });

beforeEach(() => vi.stubEnv('WEB_PUBLIC_BASE_URL', 'https://shop.example.test'));

describe.each([
  ['/contact', contact, 'Contact us', 'যোগাযোগ'],
  ['/privacy', privacy, 'Privacy policy', 'গোপনীয়তা নীতি'],
  ['/terms', terms, 'Terms and conditions', 'শর্তাবলি'],
  ['/refunds', refunds, 'Returns and refunds', 'পণ্য ও টাকা ফেরত'],
])('the page at %s', (path, page, english, bangla) => {
  it('names itself and its other language for search', async () => {
    const [en, bn] = await Promise.all([
      page.generateMetadata(at('en')),
      page.generateMetadata(at('bn')),
    ]);

    expect(en.title).toBe(`${english} · pdp.titleSuffix`);
    expect(bn.title).toBe(`${bangla} · pdp.titleSuffix`);
    expect(en.description).toBeTruthy();
    expect(bn.alternates).toEqual({
      canonical: `/bn${path}`,
      languages: { bn: `/bn${path}`, en: `/en${path}`, 'x-default': `/bn${path}` },
    });
    expect(en.robots).toBeUndefined();
  });

  it('is drawn per request, in the language of its address', async () => {
    const element = (await page.default(at('bn'))) as ReactElement<{
      locale: string;
      policy?: { path: string };
    }>;

    expect(page.dynamic).toBe('force-dynamic');
    expect(element.type).toBe(path === '/contact' ? ContactPage : PolicyPage);
    expect(element.props.locale).toBe('bn');
    expect(element.props.policy?.path ?? '/contact').toBe(path);
  });
});
