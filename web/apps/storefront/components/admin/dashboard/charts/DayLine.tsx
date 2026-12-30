import { formatCompactCount } from '../../../../lib/admin/dashboard/format';
import { CHART_COLOURS, type ChartColourName } from './colours';
import { HoverBand } from './HoverBand';
import { PlotFrame } from './PlotFrame';
import { areaPath, centreOf, labelledSteps, linePath, niceTicks } from './scale';

const MOST_LABELS = 4;

interface DayLineProps {
  /** One label for each value: "28 Dec". */
  labels: readonly string[];
  values: readonly number[];
  colour: ChartColourName;
  formatValue: (value: number) => string;
}

/** One count day by day, on its own axis from zero. */
export function DayLine({ labels, values, colour, formatValue }: DayLineProps) {
  const ticks = niceTicks(Math.max(0, ...values), 1);
  const top = ticks.at(-1) ?? 0;
  const axis = labelledSteps(values.length, MOST_LABELS).flatMap((index) => {
    const text = labels[index];
    return text ? [{ key: text, at: centreOf(index, values.length), text }] : [];
  });

  return (
    <PlotFrame ticks={ticks} formatTick={formatCompactCount} labels={axis}>
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 size-full overflow-visible"
      >
        <path d={areaPath(values, top)} className={CHART_COLOURS[colour].wash} />
        <path
          d={linePath(values, top)}
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
          strokeLinecap="round"
          className={`fill-none stroke-2 ${CHART_COLOURS[colour].stroke}`}
        />
      </svg>
      {values.map((value, index) => (
        <HoverBand key={labels[index]} index={index} count={values.length}>
          <p className="font-semibold">
            {labels[index]}: {formatValue(value)}
          </p>
        </HoverBand>
      ))}
    </PlotFrame>
  );
}
