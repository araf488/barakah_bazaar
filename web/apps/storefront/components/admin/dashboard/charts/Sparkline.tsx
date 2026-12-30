import { CHART_COLOURS, type ChartColourName } from './colours';
import { areaPath, linePath } from './scale';

/** The shape of a figure over the period, with no axis: the number beside it says how much. */
export function Sparkline({
  values,
  colour,
}: {
  values: readonly number[];
  colour: ChartColourName;
}) {
  const top = Math.max(0, ...values);
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="h-10 w-full overflow-visible"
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
  );
}
