import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { BarList } from '../BarList';
import { ChartTable } from '../ChartTable';
import { DayLine } from '../DayLine';
import { Donut } from '../Donut';
import { HourStrip } from '../HourStrip';
import { SplitBar } from '../SplitBar';
import { StackedColumns } from '../StackedColumns';
import { TrendChart, type TrendStep } from '../TrendChart';

const step = (key: string, value: number, previousValue = 0): TrendStep => ({
  key,
  axisLabel: key,
  label: key,
  previousLabel: `before ${key}`,
  value,
  previousValue,
});
const trend = (steps: TrendStep[]) =>
  render(
    <TrendChart
      steps={steps}
      names={{ current: 'Last 7 days', previous: '7 days before' }}
      lastStep="Today so far"
      unit={1}
      formatTick={String}
      formatValue={(value) => `${value} orders`}
    />,
  ).container;
const marks = (container: HTMLElement, mark: string) => [
  ...container.querySelectorAll<HTMLElement>(`[data-mark="${mark}"]`),
];

describe('TrendChart', () => {
  it('draws both periods, names them, and ends the current one with a dot', () => {
    const container = trend([step('Mon', 2, 4), step('Tue', 4, 1)]);

    expect(screen.getByText('Last 7 days')).toBeInTheDocument();
    expect(screen.getByText('7 days before')).toBeInTheDocument();
    expect(screen.getByText('Today so far')).toBeInTheDocument();
    const [, previous, current] = container.querySelectorAll('path');
    expect(previous).toHaveAttribute('d', 'M25 0 L75 75');
    expect(current).toHaveAttribute('d', 'M25 50 L75 0');
    expect(marks(container, 'dot')).toHaveLength(1);
    expect(marks(container, 'dot')[0]).toHaveStyle({ left: '75%', bottom: '100%' });
  });

  it('gives each step its two numbers', () => {
    trend([step('Mon', 2, 4)]);
    expect(screen.getByText('Mon: 2 orders')).toBeInTheDocument();
    expect(screen.getByText('before Mon: 4 orders')).toBeInTheDocument();
  });

  it('draws a flat line on the baseline when everything is zero', () => {
    const container = trend([step('Mon', 0), step('Tue', 0)]);

    const [, , current] = container.querySelectorAll('path');
    expect(current).toHaveAttribute('d', 'M25 100 L75 100');
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
  });

  it('draws one step as two dots, since one point makes no line', () => {
    const container = trend([step('12 am', 3, 1)]);

    expect(marks(container, 'dot').map((dot) => dot.style.bottom)).toEqual(['33.33%', '100%']);
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
  });

  it('draws no steps at all without failing', () => {
    const container = trend([]);
    expect(marks(container, 'dot')).toHaveLength(0);
    expect(container.innerHTML).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('keeps the plot out of the reading order: the table says it in words', () => {
    const container = trend([step('Mon', 2)]);
    expect(container.querySelector('svg')?.closest('[aria-hidden="true"]')).not.toBeNull();
  });
});

describe('HourStrip', () => {
  const day = (counts: Record<number, number>) =>
    Array.from({ length: 24 }, (_, hour) => counts[hour] ?? 0);

  it('draws a column for every hour, as tall as its count', () => {
    const { container } = render(<HourStrip hours={day({ 10: 1, 18: 4 })} formatValue={String} />);

    const columns = marks(container, 'column');
    expect(columns).toHaveLength(24);
    expect(columns[10]).toHaveStyle({ height: '25%' });
    expect(columns[18]).toHaveStyle({ height: '100%' });
    expect(columns[3]).toHaveStyle({ height: '0%' });
    expect(screen.getByText('6 pm: 4')).toBeInTheDocument();
  });

  it('draws an empty day', () => {
    const { container } = render(<HourStrip hours={day({})} formatValue={String} />);
    expect(marks(container, 'column')).toHaveLength(24);
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
  });
});

describe('BarList', () => {
  it('measures every bar against the longest', () => {
    const { container } = render(
      <BarList
        items={[
          { key: 'a', label: 'Savar, Dhaka', value: 8, valueLabel: '8' },
          { key: 'b', label: 'Tongi, Gazipur', value: 2, valueLabel: '2' },
        ]}
      />,
    );

    expect(marks(container, 'bar').map((bar) => bar.style.width)).toEqual(['100%', '25%']);
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('Savar, Dhaka8');
  });
});

describe('SplitBar', () => {
  it('sizes each part by its value, and names an empty one without drawing it', () => {
    const { container } = render(
      <SplitBar
        parts={[
          { key: 'a', label: 'Cash', detail: '3 orders', value: 3, colour: 'bg-chart-green' },
          { key: 'b', label: 'Card', detail: '0 orders', value: 0, colour: 'bg-chart-gold' },
          { key: 'c', label: 'bKash', detail: '1 order', value: 1, colour: 'bg-chart-gold' },
        ]}
      />,
    );
    expect(marks(container, 'part').map((part) => part.style.flexGrow)).toEqual(['3', '1']);
    expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      'Cash75%3 orders',
      'Card0%0 orders',
      'bKash25%1 order',
    ]);
  });
});

describe('ChartTable', () => {
  it('heads each row and column', () => {
    render(
      <ChartTable
        caption="Orders by day"
        columns={['Day', 'Orders']}
        rows={[{ key: '1', cells: ['28 Dec', '12'] }]}
      />,
    );

    expect(screen.getByText('Show as a table')).toBeInTheDocument();
    const table = document.querySelector('table')!;
    expect(table.caption).toHaveTextContent('Orders by day');
    expect([...table.querySelectorAll('thead th')].map((cell) => cell.textContent)).toEqual([
      'Day',
      'Orders',
    ]);
    expect(table.querySelector('tbody th')).toHaveTextContent('28 Dec');
    expect(table.querySelector('tbody td')).toHaveTextContent('12');
  });
});

describe('Donut', () => {
  const part = (key: string, value: number) =>
    ({ key, label: key, value, colour: 'blue' }) as const;

  it('gives each part its share of the ring, one after the other, with a gap', () => {
    const { container } = render(<Donut unit="orders" parts={[part('a', 3), part('b', 1)]} />);
    const [first, second] = marks(container, 'arc');
    expect(first).toHaveAttribute('stroke-dasharray', '74 26');
    expect(second).toHaveAttribute('stroke-dasharray', '24 76');
    expect(second).toHaveAttribute('stroke-dashoffset', '-75');
    expect(screen.getByText('4')).toBeInTheDocument();
  });

  it('closes the ring for a single part, and still lists the empty one', () => {
    const { container } = render(<Donut unit="orders" parts={[part('a', 5), part('b', 0)]} />);
    expect(marks(container, 'arc')).toHaveLength(1);
    expect(marks(container, 'arc')[0]).toHaveAttribute('stroke-dasharray', '100 0');
    expect(screen.getAllByRole('listitem')[1]).toHaveTextContent('b00%');
  });

  it('draws no ring of nothing', () => {
    const { container } = render(<Donut unit="orders" parts={[part('a', 0)]} />);
    expect(marks(container, 'arc')).toHaveLength(0);
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
  });
});

describe('StackedColumns', () => {
  it('makes each column as tall as its total, and tells its parts on hover', () => {
    const { container } = render(
      <StackedColumns
        series={[
          { key: 'x', label: 'Old', colour: 'blue' },
          { key: 'y', label: 'New', colour: 'coral' },
        ]}
        columns={[
          { key: 'mon', label: 'Mon', values: [3, 1] },
          { key: 'tue', label: 'Tue', values: [1, 1] },
        ]}
        unit={1}
        formatTick={String}
        formatValue={String}
      />,
    );
    const [monday, tuesday] = marks(container, 'column');
    expect(monday).toHaveStyle({ height: '100%' });
    expect(tuesday).toHaveStyle({ height: '50%' });
    expect(monday?.children[0]).toHaveStyle({ flexGrow: 3 });
    expect(screen.getByText('Mon: 4')).toBeInTheDocument();
    expect(screen.getByText('Old: 3')).toBeInTheDocument();
  });
});

describe('DayLine', () => {
  it('draws one line from zero, and says each day on hover', () => {
    const { container } = render(
      <DayLine labels={['1 Dec', '2 Dec']} values={[5, 10]} colour="teal" formatValue={String} />,
    );
    const [, line] = container.querySelectorAll('path');
    expect(line).toHaveAttribute('d', 'M25 50 L75 0');
    expect(screen.getByText('2 Dec: 10')).toBeInTheDocument();
  });
});
