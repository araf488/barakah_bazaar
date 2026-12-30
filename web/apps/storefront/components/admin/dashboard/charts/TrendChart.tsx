import { HoverBand } from './HoverBand';
import { PlotFrame } from './PlotFrame';
import { areaPath, centreOf, heightOf, labelledSteps, linePath, niceTicks } from './scale';

export interface TrendStep {
  key: string;
  /** Under the axis: "28 Dec". */
  axisLabel: string;
  /** In the tooltip: "28 Dec so far". */
  label: string;
  previousLabel: string;
  value: number;
  previousValue: number;
}

interface TrendChartProps {
  steps: readonly TrendStep[];
  /** What the two lines are: "Last 30 days", "30 days before". */
  names: { current: string; previous: string };
  /** What the dot at the end is: "Today so far". */
  lastStep: string;
  /** The finest step the value axis may use: 1 for a count, 100 for poysha. */
  unit: number;
  formatTick: (value: number) => string;
  formatValue: (value: number) => string;
}

const MOST_LABELS = 6;

function Legend({ names, lastStep }: Pick<TrendChartProps, 'names' | 'lastStep'>) {
  return (
    <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink">
      <li className="flex items-center gap-2">
        <span aria-hidden="true" className="h-0.5 w-5 rounded-full bg-chart-green" />
        {names.current}
      </li>
      <li className="flex items-center gap-2">
        <span aria-hidden="true" className="h-px w-5 bg-subtle" />
        {names.previous}
      </li>
      <li className="flex items-center gap-2">
        <span aria-hidden="true" className="size-2 rounded-full bg-chart-green" />
        {lastStep}
      </li>
    </ul>
  );
}

/** A round mark on a line. HTML, not SVG: the plot is stretched and would squash a circle. */
function Dot({ at, height, className }: { at: number; height: number; className: string }) {
  return (
    <span
      data-mark="dot"
      className={`absolute size-2 -translate-x-1/2 translate-y-1/2 rounded-full ring-2 ring-white ${className}`}
      style={{ left: `${at}%`, bottom: `${height}%` }}
    />
  );
}

function Lines({ steps, top }: { steps: readonly TrendStep[]; top: number }) {
  const values = steps.map((step) => step.value);
  const previous = steps.map((step) => step.previousValue);
  const last = values.length - 1;
  return (
    <>
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 size-full overflow-visible"
      >
        <path d={areaPath(values, top)} className="fill-chart-green/15" />
        <path
          d={linePath(previous, top)}
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
          className="fill-none stroke-subtle stroke-1"
        />
        <path
          d={linePath(values, top)}
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
          strokeLinecap="round"
          className="fill-none stroke-chart-green stroke-2"
        />
      </svg>
      {steps.length === 1 ? (
        <Dot at={centreOf(0, 1)} height={heightOf(previous[0] ?? 0, top)} className="bg-subtle" />
      ) : null}
      {steps.length > 0 ? (
        <Dot
          at={centreOf(last, steps.length)}
          height={heightOf(values[last] ?? 0, top)}
          className="bg-chart-green"
        />
      ) : null}
    </>
  );
}

/** A period's line over the one before it, step against step, on one axis from zero. */
export function TrendChart({
  steps,
  names,
  lastStep,
  unit,
  formatTick,
  formatValue,
}: TrendChartProps) {
  const ticks = niceTicks(
    Math.max(0, ...steps.flatMap((step) => [step.value, step.previousValue])),
    unit,
  );
  const labels = labelledSteps(steps.length, MOST_LABELS).flatMap((index) => {
    const step = steps[index];
    return step ? [{ key: step.key, at: centreOf(index, steps.length), text: step.axisLabel }] : [];
  });

  return (
    <div>
      <Legend names={names} lastStep={lastStep} />
      <PlotFrame ticks={ticks} formatTick={formatTick} labels={labels}>
        <Lines steps={steps} top={ticks.at(-1) ?? 0} />
        {steps.map((step, index) => (
          <HoverBand key={step.key} index={index} count={steps.length}>
            <p className="font-semibold">
              {step.label}: {formatValue(step.value)}
            </p>
            <p className="text-subtle">
              {step.previousLabel}: {formatValue(step.previousValue)}
            </p>
          </HoverBand>
        ))}
      </PlotFrame>
    </div>
  );
}
