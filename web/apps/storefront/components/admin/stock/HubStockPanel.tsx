import { formatCount } from '@barakah/ui';

import { fill } from '../../../lib/admin/plural';
import type { Hub, ProductStock, StockLine, StockVariant } from '../../../lib/admin/stock/api';
import { ADJUST_COPY, PRODUCT_STOCK_COPY } from '../../../lib/admin/stock/copy';
import { DEFAULT_LOW_LEVEL } from '../../../lib/admin/stock/rules';
import { AdjustForm } from './AdjustForm';
import { ChangeDetails } from './ChangeDetails';
import { LowLevelForm } from './LowLevelForm';
import { hubName, LevelPill, Pill } from './parts';

const FIGURES = [
  ['toSell', 'quantityAvailable'],
  ['onShelf', 'quantityOnHand'],
  ['reserved', 'quantityReserved'],
  ['expired', 'quantityExpired'],
] as const;

/** The level in words: a hub's own, the default, or off. */
const levelText = (reorderLevel: number | null): string => {
  if (reorderLevel === null) {
    return fill(PRODUCT_STOCK_COPY.levelDefault, { count: DEFAULT_LOW_LEVEL });
  }
  return reorderLevel === 0
    ? PRODUCT_STOCK_COPY.levelOff
    : fill(PRODUCT_STOCK_COPY.level, { count: formatCount(reorderLevel) });
};

function HubLine({ line, hubs }: { line: StockLine; hubs: Hub[] }) {
  return (
    <li className="space-y-3 rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 text-sm font-semibold break-words text-ink">
          {hubName(line, hubs)}{' '}
          <span className="font-mono text-xs font-normal text-subtle">{line.warehouseCode}</span>
        </p>
        {line.isOnSale ? <LevelPill line={line} /> : null}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
        {FIGURES.map(([key, field]) => (
          <div key={key}>
            <dt className="text-xs text-subtle">{PRODUCT_STOCK_COPY.figures[key]}</dt>
            <dd
              className={`text-lg font-semibold ${key === 'expired' && line[field] > 0 ? 'text-red-800' : 'text-ink'}`}
            >
              {formatCount(line[field])}
            </dd>
          </div>
        ))}
      </dl>
      <ChangeDetails
        value={levelText(line.reorderLevel)}
        label={fill(PRODUCT_STOCK_COPY.changeLevel, {
          pack: line.variantNameEn,
          hub: line.warehouseNameEn,
        })}
      >
        <LowLevelForm line={line} />
      </ChangeDetails>
      <ChangeDetails
        action={ADJUST_COPY.open}
        label={fill(ADJUST_COPY.openNamed, {
          pack: line.variantNameEn,
          hub: line.warehouseNameEn,
        })}
      >
        <AdjustForm line={line} />
      </ChangeDetails>
    </li>
  );
}

function PackStock({ pack, lines, hubs }: { pack: StockVariant; lines: StockLine[]; hubs: Hub[] }) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="font-semibold break-words text-ink">{pack.nameEn}</h3>
        <span className="font-mono text-xs break-all text-subtle">{pack.sku}</span>
        {pack.isActive ? null : <Pill tone="quiet">{PRODUCT_STOCK_COPY.packOff}</Pill>}
      </div>
      {lines.length > 0 ? (
        <ul className="grid items-start gap-3 lg:grid-cols-2">
          {lines.map((line) => (
            <HubLine key={line.warehouseId} line={line} hubs={hubs} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-subtle">{PRODUCT_STOCK_COPY.neverStocked}</p>
      )}
    </div>
  );
}

/** Each pack's counts at each hub that has stocked it, and the level that counts as low there. */
export function HubStockPanel({ product, hubs }: { product: ProductStock; hubs: Hub[] }) {
  return (
    <section
      aria-labelledby="hub-stock-title"
      className="space-y-6 rounded-2xl border border-border bg-white p-5"
    >
      <h2 id="hub-stock-title" className="font-display text-xl font-semibold text-ink">
        {PRODUCT_STOCK_COPY.linesTitle}
      </h2>
      {product.variants.length > 0 ? (
        product.variants.map((pack) => (
          <PackStock
            key={pack.variantId}
            pack={pack}
            hubs={hubs}
            lines={product.lines.filter((line) => line.variantId === pack.variantId)}
          />
        ))
      ) : (
        <p className="text-sm text-subtle">{PRODUCT_STOCK_COPY.noPacks}</p>
      )}
    </section>
  );
}
