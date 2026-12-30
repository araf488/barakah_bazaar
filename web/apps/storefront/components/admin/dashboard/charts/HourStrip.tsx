import { formatCompactCount, formatHour } from '../../../../lib/admin/dashboard/format';
import { HoverBand } from './HoverBand';
import { PlotFrame } from './PlotFrame';
import { centreOf, heightOf, niceTicks } from './scale';

/** 12 am, 6 am, 12 pm and 6 pm: enough to place any hour between them. */
const LABEL_EVERY_HOURS = 6;

interface HourStripProps {
  /** One count for each hour of the day, from midnight. */
  hours: readonly number[];
  formatValue: (value: number) => string;
}

/** A column for each hour of the day. */
export function HourStrip({ hours, formatValue }: HourStripProps) {
  const ticks = niceTicks(Math.max(0, ...hours), 1);
  const top = ticks.at(-1) ?? 0;
  const labels = hours.flatMap((_, hour) =>
    hour % LABEL_EVERY_HOURS === 0
      ? [{ key: String(hour), at: centreOf(hour, hours.length), text: formatHour(hour) }]
      : [],
  );

  return (
    <PlotFrame ticks={ticks} formatTick={formatCompactCount} labels={labels}>
      <div className="absolute inset-0 flex items-end">
        {hours.map((count, hour) => (
          <div key={hour} className="flex h-full flex-1 items-end px-px">
            <div
              data-mark="column"
              className="w-full rounded-t bg-chart-blue"
              style={{ height: `${heightOf(count, top)}%` }}
            />
          </div>
        ))}
      </div>
      {hours.map((count, hour) => (
        <HoverBand key={hour} index={hour} count={hours.length}>
          <p className="font-semibold">
            {formatHour(hour)}: {formatValue(count)}
          </p>
        </HoverBand>
      ))}
    </PlotFrame>
  );
}
