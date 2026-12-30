import { CHART_COLOURS, type ChartColourName } from './colours';
import { HoverBand } from './HoverBand';
import { PlotFrame } from './PlotFrame';
import { centreOf, heightOf, niceTicks } from './scale';

export interface StackSeries {
  key: string;
  label: string;
  colour: ChartColourName;
}

export interface StackColumn {
  key: string;
  label: string;
  /** One for each series, in the same order. */
  values: readonly number[];
}

interface StackedColumnsProps {
  /** From the foot of a column up. */
  series: readonly StackSeries[];
  columns: readonly StackColumn[];
  /** The finest step the value axis may use: 1 for a count, 100 for poysha. */
  unit: number;
  formatTick: (value: number) => string;
  formatValue: (value: number) => string;
}

export const totalOf = ({ values }: StackColumn): number =>
  values.reduce((sum, value) => sum + value, 0);

function Swatch({ colour }: { colour: ChartColourName }) {
  return (
    <span
      aria-hidden="true"
      className={`size-2.5 shrink-0 rounded-sm ${CHART_COLOURS[colour].fill}`}
    />
  );
}

/** A column for each step, stacked from the same coloured parts. */
export function StackedColumns({
  series,
  columns,
  unit,
  formatTick,
  formatValue,
}: StackedColumnsProps) {
  const ticks = niceTicks(Math.max(0, ...columns.map(totalOf)), unit);
  const top = ticks.at(-1) ?? 0;
  const labels = columns.map(({ key, label }, index) => ({
    key,
    at: centreOf(index, columns.length),
    text: label,
  }));

  return (
    <div>
      <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink">
        {series.map((part) => (
          <li key={part.key} className="flex items-center gap-2">
            <Swatch colour={part.colour} />
            {part.label}
          </li>
        ))}
      </ul>
      <PlotFrame ticks={ticks} formatTick={formatTick} labels={labels}>
        <div className="absolute inset-0 flex items-end">
          {columns.map((column) => (
            <div key={column.key} className="flex h-full flex-1 items-end justify-center">
              <div
                data-mark="column"
                className="flex w-3/5 max-w-10 flex-col-reverse gap-0.5 overflow-hidden rounded-t"
                style={{ height: `${heightOf(totalOf(column), top)}%` }}
              >
                {series.map((part, index) => (
                  <div
                    key={part.key}
                    className={CHART_COLOURS[part.colour].fill}
                    style={{ flexGrow: column.values[index] ?? 0, flexBasis: 0 }}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
        {columns.map((column, step) => (
          <HoverBand key={column.key} index={step} count={columns.length}>
            <p className="font-semibold">
              {column.label}: {formatValue(totalOf(column))}
            </p>
            {series.map((part, index) => (
              <p key={part.key} className="flex items-center gap-1.5 text-subtle">
                <Swatch colour={part.colour} />
                {part.label}: {formatValue(column.values[index] ?? 0)}
              </p>
            ))}
          </HoverBand>
        ))}
      </PlotFrame>
    </div>
  );
}
