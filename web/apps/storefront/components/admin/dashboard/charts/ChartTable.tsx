import { CHART_COPY } from '../../../../lib/admin/dashboard/copy';
import { fill } from '../../../../lib/admin/plural';

/** One row: its heading, then a value for each remaining column. */
export interface ChartRow {
  key: string;
  cells: readonly string[];
}

interface ChartTableProps {
  /** What the table is of, for a screen reader: the chart's own title. */
  caption: string;
  columns: readonly string[];
  rows: readonly ChartRow[];
}

/** Every number behind a chart, for a reader who cannot hover it or see it. */
export function ChartTable({ caption, columns, rows }: ChartTableProps) {
  return (
    <details className="mt-3">
      <summary className="flex min-h-11 w-fit items-center text-sm font-semibold text-brand underline-offset-4 hover:underline">
        {CHART_COPY.showTable}
      </summary>
      <div
        role="region"
        aria-label={fill(CHART_COPY.table, { title: caption })}
        tabIndex={0}
        className="mt-1 max-h-80 overflow-auto rounded-xl border border-border"
      >
        <table className="w-full text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {columns.map((column, index) => (
                <th
                  key={column}
                  scope="col"
                  className={`sticky top-0 bg-warm px-3 py-2 font-semibold whitespace-nowrap text-ink ${index === 0 ? 'text-start' : 'text-end'}`}
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, cells: [heading, ...values] }) => (
              <tr key={key} className="border-t border-border">
                <th scope="row" className="px-3 py-2 text-start font-normal whitespace-nowrap">
                  {heading}
                </th>
                {values.map((value, index) => (
                  <td
                    key={columns[index + 1]}
                    className="px-3 py-2 text-end whitespace-nowrap tabular-nums"
                  >
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
