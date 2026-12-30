import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
} from '../../../infra/prisma/prisma-client';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { DashboardBucket } from '../dashboard.constants';
import { countedOrder, dhakaBucket, refundedPoysha, unpaidOnline, within } from '../dashboard.sql';

/** The orders placed in one hour or day. A bucket with none has no row. */
export interface SalesBucketRow {
  readonly key: string;
  /** Orders that count as a sale, and what they are worth less refunds. */
  readonly orders: number;
  readonly salesPoysha: bigint;
  /** Every order placed but unpaid online ones, and how many of those fell through. */
  readonly placed: number;
  readonly cancelled: number;
}

export interface PaymentRow {
  readonly method: PaymentMethod;
  readonly orders: number;
  readonly salesPoysha: bigint;
}

export interface HourRow {
  readonly key: string;
  readonly orders: number;
}

export interface AreaRow {
  readonly district: string;
  readonly upazila: string;
  readonly orders: number;
}

const PLACED_AT = Prisma.sql`o.placed_at`;

const salesSum = (): Prisma.Sql =>
  Prisma.sql`COALESCE(SUM(o.total_poysha - ${refundedPoysha()}) FILTER (WHERE ${countedOrder()}), 0)::bigint`;

/** Placed and later called off, by cancelling it or by giving all of the money back. */
const fellThrough = (): Prisma.Sql => Prisma.sql`(
  o.status::text IN (${OrderStatus.CANCELLED}, ${OrderStatus.REFUNDED})
  OR o.payment_status::text = ${PaymentStatus.REFUNDED}
)`;

/** Orders by when they were placed. Read-only; `null` when the database could not be read. */
@Injectable()
export class SalesRepository {
  constructor(
    private readonly prisma: PrismaService,
    @InjectPinoLogger(SalesRepository.name) private readonly logger: PinoLogger,
  ) {}

  async findBuckets(
    from: Date,
    to: Date,
    bucket: DashboardBucket,
  ): Promise<SalesBucketRow[] | null> {
    try {
      const key = dhakaBucket(PLACED_AT, bucket);
      return await this.prisma.$queryRaw<SalesBucketRow[]>(Prisma.sql`
        SELECT ${key} AS key,
          (COUNT(*) FILTER (WHERE ${countedOrder()}))::int AS orders,
          ${salesSum()} AS "salesPoysha",
          COUNT(*)::int AS placed,
          (COUNT(*) FILTER (WHERE ${fellThrough()}))::int AS cancelled
        FROM orders o
        WHERE ${within(PLACED_AT, from, to)} AND NOT ${unpaidOnline()}
        GROUP BY ${key}`);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in SalesRepository.findBuckets');
      return null;
    }
  }

  async findPayments(from: Date, to: Date): Promise<PaymentRow[] | null> {
    try {
      return await this.prisma.$queryRaw<PaymentRow[]>(Prisma.sql`
        SELECT o.payment_method::text AS method, COUNT(*)::int AS orders,
          ${salesSum()} AS "salesPoysha"
        FROM orders o
        WHERE ${within(PLACED_AT, from, to)} AND ${countedOrder()}
        GROUP BY o.payment_method`);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in SalesRepository.findPayments');
      return null;
    }
  }

  /** Orders by the hour of the day they came in, every day of the period together. */
  async findHours(from: Date, to: Date): Promise<HourRow[] | null> {
    try {
      const key = dhakaBucket(PLACED_AT, 'hour');
      return await this.prisma.$queryRaw<HourRow[]>(Prisma.sql`
        SELECT ${key} AS key, COUNT(*)::int AS orders
        FROM orders o
        WHERE ${within(PLACED_AT, from, to)} AND ${countedOrder()}
        GROUP BY ${key}`);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in SalesRepository.findHours');
      return null;
    }
  }

  async findAreas(from: Date, to: Date, take: number): Promise<AreaRow[] | null> {
    try {
      return await this.prisma.$queryRaw<AreaRow[]>(Prisma.sql`
        SELECT o.district, o.upazila, COUNT(*)::int AS orders
        FROM orders o
        WHERE ${within(PLACED_AT, from, to)} AND ${countedOrder()}
        GROUP BY o.district, o.upazila
        ORDER BY COUNT(*) DESC, o.district, o.upazila
        LIMIT ${take}`);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in SalesRepository.findAreas');
      return null;
    }
  }
}
