import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

const redirect = vi.fn();
vi.mock('../../../../i18n/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../i18n/navigation')>()),
  redirect,
}));
vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(
    async () => (key: string, values?: { term: string }) =>
      values ? `${key}(${values.term})` : key,
  ),
}));
vi.mock('../../../../lib/api/catalog', () => ({ listProducts: vi.fn() }));

const { default: SearchPage, generateMetadata } = await import('../page');

const props = (query: Record<string, string>) => ({
  params: Promise.resolve({ locale: 'bn' }),
  searchParams: Promise.resolve(query),
});

describe('search page', () => {
  it('lists what matches, best first, with the words ready to change', async () => {
    const page = (await SearchPage(props({ q: ' দই ', page: '2' }))) as ReactElement<{
      children: ReactElement<{ action: string; children: ReactNode[] }>;
    }>;
    expect(page.props).toMatchObject({
      title: 'searchTitle(দই)',
      categories: [],
      list: { sort: 'relevance', freshOnly: false, page: 2, term: 'দই' },
    });
    const form = page.props.children;
    expect(form.props.action).toBe('/bn/search');
    expect((form.props.children[0] as ReactElement).props).toMatchObject({
      name: 'q',
      defaultValue: 'দই',
    });
  });

  it.each([{}, { q: '  ' }, { q: 'd' }])('opens every product for %o', async (query) => {
    redirect.mockReset();
    await SearchPage(props(query));
    expect(redirect).toHaveBeenCalledExactlyOnceWith({ href: '/products', locale: 'bn' });
  });

  it('stays out of search engines', async () => {
    const metadata = await generateMetadata(props({ q: 'দই' }));
    expect(metadata.robots).toEqual({ index: false, follow: true });
    expect(metadata.title).toBe('listing.searchTitle(দই) · pdp.titleSuffix');
  });
});
