import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { AuditEntry, AuditNames } from '../../../../lib/admin/audit/api';
import type { AuditQuery } from '../../../../lib/admin/audit/query';
import { AuditView } from '../AuditView';

vi.mock('next/form', () => ({
  default: ({ action, children }: { action: string; children: ReactNode }) => (
    <form aria-label="filters" action={action}>
      {children}
    </form>
  ),
}));

const WHO = '7d3f3f0e-6f0a-4c53-9f0e-0c9a4b6f3a11';
const NAMES: AuditNames = {
  people: [
    { id: 'u-1', name: 'Nadia Islam' },
    { id: 'u-2', name: 'Rafiq Ahmed' },
  ],
  byId: { 'h-1': 'Mirpur Hub' },
};

const entry = (over: Partial<AuditEntry> = {}): AuditEntry => ({
  id: 'a-1',
  actorId: 'u-1',
  actorName: 'Nadia Islam',
  actorEmail: 'nadia@example.com',
  actorRole: 'OPS',
  action: 'variant.updated',
  entityType: 'ProductVariant',
  entityId: 'v-1',
  targetType: 'Product',
  targetId: 'p-1',
  targetLabel: 'Miniket Rice, 5 kg',
  before: { pricePoysha: 45_000, brand: 'Pran' },
  after: { pricePoysha: 48_000, brand: 'Pran' },
  requestId: 'req-1',
  createdAt: '2026-12-29T10:00:00.000Z',
  ...over,
});

const view = (
  items: AuditEntry[] = [entry()],
  query: AuditQuery = { page: 1 },
  meta: { totalItems?: number; totalPages?: number; hasNextPage?: boolean } = {},
) => (
  <AuditView
    query={query}
    names={NAMES}
    result={{
      ok: true,
      data: {
        items,
        meta: {
          page: query.page,
          limit: 20,
          totalItems: items.length,
          totalPages: 1,
          hasNextPage: false,
          ...meta,
        },
      },
    }}
  />
);
const row = () => screen.getAllByRole('listitem')[0] as HTMLElement;
const cells = (label: string) => {
  const term = screen.getByText(label, { selector: 'dt' });
  return [...(term.parentElement as HTMLElement).querySelectorAll('dd')].map(
    (cell) => cell.textContent,
  );
};

describe('an entry', () => {
  it('says who did what, when, and as what', () => {
    render(view());

    expect(row()).toHaveTextContent('Nadia Islam edited the pack Miniket Rice, 5 kg');
    expect(row()).toHaveTextContent('29 Dec 2026, 4:00 pm, as Operations');
    expect(within(row()).getByRole('link', { name: 'Miniket Rice, 5 kg' })).toHaveAttribute(
      'href',
      '/admin/catalog/p-1',
    );
  });

  it('folds each change away, with what it was and what it is', () => {
    render(view());

    expect(within(row()).getByText('Changed: Price')).toBeInTheDocument();
    expect(cells('Price')).toEqual(['Before: ৳450.00', 'After: ৳480.00']);
    expect(screen.queryByText('Brand', { selector: 'dt' })).not.toBeInTheDocument();
  });

  it('lists something new without a before', () => {
    render(view([entry({ action: 'variant.created', before: null, after: { sku: 'RICE-5' } })]));

    expect(within(row()).getByText('Details')).toBeInTheDocument();
    expect(cells('SKU')).toEqual(['RICE-5']);
  });

  it('gives what was only noted once, and says plainly when what came after was not', () => {
    render(view([entry({ before: { status: 'PENDING' }, after: { rating: 2 } })]));

    expect(cells('Status')).toEqual(['Before: Pending', 'After: Not recorded']);
    expect(cells('Rating')).toEqual(['2']);
  });

  it('names the hub a stock level changed at', () => {
    render(
      view([
        entry({
          action: 'stock.low_level_changed',
          before: { warehouseId: 'h-1', reorderLevel: 5 },
          after: { warehouseId: 'h-1', reorderLevel: 7 },
        }),
      ]),
    );

    expect(cells('Hub')).toEqual(['Mirpur Hub']);
    expect(cells('Low-stock level')).toEqual(['Before: 5', 'After: 7']);
  });

  it('says so when nothing more was recorded', () => {
    render(view([entry({ action: 'auth.password_changed', before: null, after: null })]));

    expect(within(row()).getByText('No details were recorded.')).toBeInTheDocument();
  });

  it('says so when a form was saved with nothing changed', () => {
    render(view([entry({ before: { sku: 'RICE-5' }, after: { sku: 'RICE-5' } })]));

    expect(within(row()).getByText('Details')).toBeInTheDocument();
    expect(within(row()).getByText('Saved without changing anything.')).toBeInTheDocument();
  });

  it('keeps what an investigation needs: the email then, the ids, and the record’s history', () => {
    render(view());

    expect(cells('Email at the time')).toEqual(['nadia@example.com']);
    expect(cells('Record id')).toEqual(['v-1']);
    expect(cells('Request id')).toEqual(['req-1']);
    expect(screen.getByRole('link', { name: 'Everything done to this record' })).toHaveAttribute(
      'href',
      '/admin/audit-log?record=v-1',
    );
  });

  it('leaves out an email or a request that was not recorded', () => {
    render(view([entry({ actorEmail: null, requestId: null })]));

    expect(screen.queryByText('Email at the time')).not.toBeInTheDocument();
    expect(screen.queryByText('Request id')).not.toBeInTheDocument();
  });
});

describe('the filters', () => {
  const value = (label: string) =>
    (screen.getByLabelText(label) as HTMLInputElement | HTMLSelectElement).value;

  it('start open, with nothing to clear', () => {
    render(view());

    expect([value('Staff member'), value('What'), value('From'), value('To')]).toEqual([
      '',
      '',
      '',
      '',
    ]);
    expect(screen.queryByRole('link', { name: 'Clear' })).not.toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'filters' })).toHaveAttribute(
      'action',
      '/admin/audit-log',
    );
  });

  it('show what the address says, on any page of it', () => {
    render(
      view([entry()], {
        page: 2,
        who: 'u-2',
        what: 'product.updated',
        from: '2026-12-01',
        to: '2026-12-29',
      }),
    );

    expect([value('Staff member'), value('What'), value('From'), value('To')]).toEqual([
      'u-2',
      'product.updated',
      '2026-12-01',
      '2026-12-29',
    ]);
    expect(screen.getByRole('link', { name: 'Clear' })).toHaveAttribute('href', '/admin/audit-log');
  });

  it('put the choices under the kind of record they are about', () => {
    render(view());

    const products = screen.getByRole('group', { name: 'Products' });
    expect(within(products).getAllByRole('option')[0]).toHaveTextContent('All product changes');
  });

  it('keep someone who is not in the list chosen', () => {
    render(view([entry()], { page: 1, who: WHO }));

    expect(value('Staff member')).toBe(WHO);
    expect(screen.getByRole('option', { name: 'Selected person' })).toHaveValue(WHO);
  });

  it('are drawn again when the address changes, as when they are cleared', () => {
    const { rerender } = render(view([entry()], { page: 1, what: 'Product', from: '2026-12-01' }));
    rerender(view());

    expect(screen.getByLabelText('What')).toHaveValue('');
    expect(screen.getByLabelText('From')).toHaveValue('');
  });

  it('keep one record in the address, and offer the way out of it', () => {
    render(view([entry()], { page: 2, record: 'v-1', what: 'ProductVariant' }));

    expect(screen.getByText('Only what was done to one record.')).toBeInTheDocument();
    expect(
      screen.getByRole('form', { name: 'filters' }).querySelector('input[name=record]'),
    ).toHaveValue('v-1');
    expect(screen.getByRole('link', { name: 'Show every record' })).toHaveAttribute(
      'href',
      '/admin/audit-log?what=ProductVariant',
    );
  });
});

describe('the list', () => {
  it('counts the entries, and says what is kept elsewhere', () => {
    render(view([entry()], { page: 1 }, { totalItems: 41 }));

    expect(screen.getByText('41 entries')).toBeInTheDocument();
    expect(
      screen.getByText(/an order’s status changes are in the order’s own history/),
    ).toBeInTheDocument();
  });

  it('carries the filters to the next page', () => {
    render(view([entry()], { page: 2, what: 'Product' }, { totalPages: 3, hasNextPage: true }));

    expect(screen.getByRole('link', { name: 'Next page' })).toHaveAttribute(
      'href',
      '/admin/audit-log?what=Product&page=3',
    );
  });

  it.each([
    [{ page: 1 }, 'Nothing has been recorded yet.'],
    [{ page: 1, what: 'Product' }, 'Nothing matches these filters.'],
    [
      { page: 1, from: '2026-12-29', to: '2026-12-01' },
      'The last day is before the first. Change one of the dates.',
    ],
  ])('explains an empty page of %j', (query, message) => {
    render(view([], query));

    expect(screen.getByText(message)).toBeInTheDocument();
  });

  it('leads back from past the last page', () => {
    render(view([], { page: 9, what: 'Product' }, { totalItems: 3 }));

    expect(screen.getByRole('link', { name: 'Go to the first page' })).toHaveAttribute(
      'href',
      '/admin/audit-log?what=Product',
    );
  });

  it('offers another try when it could not be loaded, with the filters still there', () => {
    render(
      <AuditView
        query={{ page: 1, what: 'Product' }}
        names={NAMES}
        result={{ ok: false, status: 503 }}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      'The audit log could not be loaded just now.',
    );
    expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/admin/audit-log?what=Product',
    );
    expect(screen.getByLabelText('What')).toHaveValue('Product');
  });
});
