import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Prisma, UserRole } from '../../../infra/prisma/prisma-client';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { countedOrder, within } from '../dashboard.sql';
import { Period } from '../period';

/** How many people ordered in a period, and how many of those had ordered before it began. */
export interface OrderingCustomersRow {
  readonly ordering: number;
  readonly returning: number;
}

export interface AbandonedCartsRow {
  readonly count: number;
  readonly valuePoysha: bigint;
}

export interface NewCustomerRow {
  readonly id: string;
  readonly fullName: string | null;
  readonly createdAt: Date;
  readonly emailVerifiedAt: Date | null;
  readonly phoneVerifiedAt: Date | null;
}

const PLACED_AT = Prisma.sql`o.placed_at`;

/** Who ordered: the account, or for a guest the phone number, which every one of their orders has. */
const BUYER = Prisma.sql`COALESCE(o.user_id::text, o.phone)`;

/** Customers as numbers. Read-only; `null` when the database could not be read. */
@Injectable()
export class CustomerReportRepository {
  constructor(
    private readonly prisma: PrismaService,
    @InjectPinoLogger(CustomerReportRepository.name) private readonly logger: PinoLogger,
  ) {}

  /** Customer accounts opened in the period, and in the one before it. */
  async countNew({
    from,
    to,
    previousFrom,
    previousTo,
  }: Period): Promise<{ current: number; previous: number } | null> {
    try {
      const joined = (gte: Date, lt: Date): Promise<number> =>
        this.prisma.user.count({ where: { role: UserRole.CUSTOMER, createdAt: { gte, lt } } });
      const [current, previous] = await Promise.all([
        joined(from, to),
        joined(previousFrom, previousTo),
      ]);

      return { current, previous };
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in CustomerReportRepository.countNew');
      return null;
    }
  }

  async countOrdering(from: Date, to: Date): Promise<OrderingCustomersRow | null> {
    try {
      const [row] = await this.prisma.$queryRaw<OrderingCustomersRow[]>(Prisma.sql`
        SELECT COUNT(*)::int AS ordering,
          (COUNT(*) FILTER (WHERE c.buyer IN (
            SELECT ${BUYER} FROM orders o
            WHERE ${PLACED_AT} < ${from} AND ${countedOrder()}
          )))::int AS "returning"
        FROM (
          SELECT DISTINCT ${BUYER} AS buyer
          FROM orders o
          WHERE ${within(PLACED_AT, from, to)} AND ${countedOrder()}
        ) c`);

      return row;
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in CustomerReportRepository.countOrdering',
      );
      return null;
    }
  }

  /**
   * Baskets last touched from `from` up to `to` whose owner has not ordered since. An order that
   * was cancelled or never paid still counts as ordering: that customer did not walk away here.
   */
  async findAbandonedCarts(from: Date, to: Date): Promise<AbandonedCartsRow | null> {
    try {
      const touched = Prisma.sql`MAX(l.updated_at)`;
      const [row] = await this.prisma.$queryRaw<AbandonedCartsRow[]>(Prisma.sql`
        SELECT COUNT(*)::int AS count, COALESCE(SUM(b.value), 0)::bigint AS "valuePoysha"
        FROM (
          SELECT c.user_id, ${touched} AS touched_at,
            SUM(l.quantity * l.unit_price_poysha_at_add) AS value
          FROM cart_items l
          JOIN carts c ON c.id = l.cart_id
          GROUP BY c.id
          HAVING ${within(touched, from, to)}
        ) b
        WHERE NOT EXISTS (
          SELECT 1 FROM orders o WHERE o.user_id = b.user_id AND ${PLACED_AT} >= b.touched_at
        )`);

      return row;
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in CustomerReportRepository.findAbandonedCarts',
      );
      return null;
    }
  }

  /** The newest accounts. Selects no email or phone, only when each was verified. */
  async findNewest(take: number): Promise<NewCustomerRow[] | null> {
    try {
      return await this.prisma.user.findMany({
        where: { role: UserRole.CUSTOMER },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take,
        select: {
          id: true,
          fullName: true,
          createdAt: true,
          emailVerifiedAt: true,
          phoneVerifiedAt: true,
        },
      });
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in CustomerReportRepository.findNewest',
      );
      return null;
    }
  }
}
