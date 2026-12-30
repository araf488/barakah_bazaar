import { PaymentConstants } from './payment.constants';

/**
 * Rows a sweep has just looked at, which sit out for a while so they cannot fill the oldest-first
 * batch and starve the ones behind them.
 *
 * In memory and per instance. Losing it on a restart only means looking again early, because every
 * write a sweep makes is conditional or claim-guarded.
 */
export class SetAside {
  private readonly since = new Map<string, number>();

  constructor(private readonly cooldownMs: number) {}

  add(id: string, now: number): void {
    this.since.set(id, now);
  }

  /**
   * The next batch without the rows set aside; null when `read` could not read. Asks for one extra
   * row per row set aside, so they cannot eat into the batch.
   */
  async batch<Row>(
    now: number,
    read: (take: number) => Promise<Row[] | null>,
    idOf: (row: Row) => string,
  ): Promise<Row[] | null> {
    this.forgetExpired(now);
    const rows = await read(PaymentConstants.ReconcileBatchSize + this.since.size);

    return rows === null
      ? null
      : rows
          .filter((row) => !this.since.has(idOf(row)))
          .slice(0, PaymentConstants.ReconcileBatchSize);
  }

  private forgetExpired(now: number): void {
    for (const [id, since] of this.since) {
      if (now - since >= this.cooldownMs) {
        this.since.delete(id);
      }
    }
  }
}
