import { formatPercent } from '../../../../lib/admin/dashboard/format';

export interface SplitPart {
  key: string;
  label: string;
  value: number;
  /** Under the name: "5 orders, ৳10,300". */
  detail: string;
  /** The background class of the part, and of the swatch that names it. */
  colour: string;
}

const FULL = 100;

/** One whole in its parts, side by side, with each part's name and share below. */
export function SplitBar({ parts }: { parts: readonly SplitPart[] }) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  return (
    <>
      <div aria-hidden="true" className="flex h-4 gap-0.5 overflow-hidden rounded">
        {parts
          .filter((part) => part.value > 0)
          .map((part) => (
            <div
              key={part.key}
              data-mark="part"
              className={`min-w-1 ${part.colour}`}
              style={{ flexGrow: part.value, flexBasis: 0 }}
            />
          ))}
      </div>
      <ul className="mt-4 space-y-3 text-sm">
        {parts.map((part) => (
          <li key={part.key} className="flex items-start gap-2.5">
            <span
              aria-hidden="true"
              className={`mt-1.5 size-2.5 shrink-0 rounded-sm ${part.colour}`}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3 text-ink">
                <span>{part.label}</span>
                <span className="font-semibold tabular-nums">
                  {formatPercent(total === 0 ? 0 : (part.value / total) * FULL)}
                </span>
              </div>
              <p className="text-subtle">{part.detail}</p>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
