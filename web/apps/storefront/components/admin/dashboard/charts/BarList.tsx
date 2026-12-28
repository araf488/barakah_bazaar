import { heightOf } from './scale';

export interface BarItem {
  key: string;
  label: string;
  value: number;
  valueLabel: string;
}

/** Named amounts, longest first as given, each with its number beside it and a bar beneath. */
export function BarList({ items }: { items: readonly BarItem[] }) {
  const top = Math.max(0, ...items.map((item) => item.value));
  return (
    <ol className="space-y-3">
      {items.map((item) => (
        <li key={item.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm text-ink">
            <span className="min-w-0 break-words">{item.label}</span>
            <span className="shrink-0 font-semibold tabular-nums">{item.valueLabel}</span>
          </div>
          <div
            aria-hidden="true"
            data-mark="bar"
            className="mt-1.5 h-2 rounded-e bg-brand"
            style={{ width: `${heightOf(item.value, top)}%` }}
          />
        </li>
      ))}
    </ol>
  );
}
