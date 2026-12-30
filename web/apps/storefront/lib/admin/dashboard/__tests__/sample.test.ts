import { describe, expect, it } from 'vitest';

import { type Glance, sampleGlance } from '../sample';

/** 1:30 am on 30 December in Dhaka, still the 29th in UTC. */
const NOW = new Date('2026-12-29T19:30:00Z');
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
const glance = (): Glance => sampleGlance('SUPER_ADMIN', NOW);

describe('sampleGlance', () => {
  it('covers thirty Dhaka days up to today', () => {
    const { sales, traffic } = glance();
    expect(sales.trend).toHaveLength(30);
    expect(sales.trend[0]?.key).toBe('2026-12-01');
    expect(sales.trend.at(-1)?.key).toBe('2026-12-30');
    expect(sales.trend.at(-1)?.previousKey).toBe('2026-11-30');
    expect(traffic.keys).toEqual(sales.trend.map((point) => point.key));
  });

  it('adds up: every chart of orders comes to the same total', () => {
    const { sales, statuses, traffic, customers } = glance();
    const total = sum(sales.trend.map((point) => point.orders));
    expect(total).toBe(890);
    expect(sales.orders.current).toBe(890);
    expect(traffic.orders.metric).toEqual(sales.orders);
    expect(sum(sales.payments.map((share) => share.orders))).toBe(890);
    // The week's orders: 35 + 43 + 47 + 34 + 33 + 36, and 30 the day before those.
    expect(sum(statuses.filter((s) => s.status !== 'CANCELLED').map((s) => s.orders))).toBe(258);
    expect(customers.map((day) => day.firstOrder + day.returning)).toEqual(
      sales.trend.slice(-7).map((point) => point.orders),
    );
  });

  it('splits each day’s sales over the categories without losing any', () => {
    const { sales, categories } = glance();
    expect(categories.map((day) => sum(Object.values(day.salesPoysha)))).toEqual(
      sales.trend.slice(-7).map((point) => point.salesPoysha),
    );
  });

  it('counts every day of each line', () => {
    const { traffic } = glance();
    for (const { metric, days } of [traffic.visitors, traffic.registrations, traffic.orders]) {
      expect(days).toHaveLength(30);
      expect(metric.current).toBe(sum(days));
    }
  });

  it.each(['OPS', 'WAREHOUSE', 'SUPPORT'] as const)('gives %s no money at all', (role) => {
    const { sales } = sampleGlance(role, NOW);
    expect(sales.salesPoysha).toBeUndefined();
    expect(sales.averageOrderPoysha).toBeUndefined();
    expect(JSON.stringify(sales)).not.toContain('Poysha');
  });
});
