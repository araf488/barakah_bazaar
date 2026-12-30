import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { sampleGlance } from '../../../../lib/admin/dashboard/sample';
import type { StaffRole } from '../../../../lib/admin/roles';
import { GlanceSection } from '../GlanceSection';
import { GlanceTiles } from '../GlanceTiles';

const NOW = new Date('2026-12-30T06:00:00Z');
const show = (role: StaffRole) => render(<GlanceSection role={role} now={NOW} />);
const card = (name: string) => within(screen.getByRole('region', { name }));

describe('GlanceSection', () => {
  it('leads with four figures for the owner, each against the period before', () => {
    // The tiles alone: the whole tab is a large page to search by role.
    render(<GlanceTiles glance={sampleGlance('SUPER_ADMIN', NOW)} />);
    const figures = card('Key figures');
    expect(figures.getAllByRole('term').map((term) => term.textContent)).toEqual([
      'Sales',
      'Orders',
      'Average order',
      'New customers',
    ]);
    expect(figures.getByText('890')).toBeInTheDocument();
    expect(figures.getByText(/from 706/)).toBeInTheDocument();
  });

  it.each(['OPS', 'WAREHOUSE', 'SUPPORT'] as const)('shows %s no sales and no taka', (role) => {
    const { container } = show(role);
    expect(screen.queryByRole('region', { name: 'Key figures' })).not.toBeInTheDocument();
    expect(container).not.toHaveTextContent('৳');
  });

  it.each(['SUPER_ADMIN', 'OPS', 'WAREHOUSE', 'MARKETING', 'SUPPORT'] as const)(
    'counts visitors, registrations and orders for %s',
    (role) => {
      show(role);
      const traffic = card('Visitors, registrations and orders by day');
      expect(traffic.getByText('24,843')).toBeInTheDocument();
      expect(traffic.getByText('224')).toBeInTheDocument();
      expect(traffic.getByText('890')).toBeInTheDocument();
      const rows = traffic.getAllByRole('row', { hidden: true });
      expect(rows).toHaveLength(31);
      expect(rows.at(-1)).toHaveTextContent('30 Dec948936');
    },
  );

  it('names every status with its count and share', () => {
    show('SUPPORT');
    const rows = card('Orders by status, last 7 days').getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      'Placed176.3%',
      'Confirmed3412.5%',
      'Picking228.1%',
      'Out for delivery4115.1%',
      'Delivered14453.1%',
      'Cancelled134.8%',
    ]);
  });
});
