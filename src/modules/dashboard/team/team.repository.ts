import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  OrderStatus,
  Prisma,
  StaffInvitationStatus,
  UserRole,
} from '../../../infra/prisma/prisma-client';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { AdminAuditActions } from '../../admin/admin.constants';
import { within } from '../dashboard.sql';
import { ActivitySource } from './team.constants';

export interface TeamMemberRow {
  readonly id: string;
  readonly name: string;
  readonly role: UserRole;
  readonly mfaEnabled: boolean;
  /** When a session that is still live was last used. */
  readonly liveAt: Date | null;
  /** The latest sign of them: any session, or failing that a sign-in in the audit trail. */
  readonly lastActiveAt: Date | null;
}

export interface WorkRow {
  readonly actorId: string;
  readonly source: ActivitySource;
  readonly action: string;
  readonly count: number;
}

export interface OrderSpeedRow {
  readonly confirmMinutes: number | null;
  readonly dispatchMinutes: number | null;
}

export interface StaffSpeedRow {
  readonly id: string;
  readonly name: string;
  readonly confirmed: number;
  readonly dispatched: number;
}

const HAPPENED_AT = Prisma.sql`e.created_at`;

/** The staff as numbers. Read-only; `null` when the database could not be read. */
@Injectable()
export class TeamRepository {
  constructor(
    private readonly prisma: PrismaService,
    @InjectPinoLogger(TeamRepository.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Everyone with a working staff account, whoever was active last first. Old sessions are deleted
   * by the sweeper, which is why the audit trail is asked as well.
   */
  async findTeam(): Promise<TeamMemberRow[] | null> {
    try {
      const usedAt = Prisma.sql`COALESCE(s.last_used_at, s.created_at)`;

      return await this.prisma.$queryRaw<TeamMemberRow[]>(Prisma.sql`
        SELECT u.id::text AS id, COALESCE(u.full_name, u.email) AS name, u.role::text AS role,
          u.totp_enabled_at IS NOT NULL AS "mfaEnabled", used.live AS "liveAt",
          GREATEST(used.latest, (
            SELECT MAX(a.created_at) FROM admin_audit_log a
            WHERE a.actor_id = u.id AND a.action = ${AdminAuditActions.AuthLogin}
          )) AS "lastActiveAt"
        FROM users u
        CROSS JOIN LATERAL (
          SELECT MAX(${usedAt}) AS latest, MAX(${usedAt}) FILTER (WHERE s.revoked_at IS NULL) AS live
          FROM sessions s WHERE s.user_id = u.id
        ) used
        WHERE u.role::text <> ${UserRole.CUSTOMER} AND u.is_active
        ORDER BY "lastActiveAt" DESC NULLS LAST, name, u.id`);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in TeamRepository.findTeam');
      return null;
    }
  }

  /** What each person did in a stretch of time, counted by action. Signing in is not work. */
  async countWork(from: Date, to: Date): Promise<WorkRow[] | null> {
    try {
      const during = within(HAPPENED_AT, from, to);

      return await this.prisma.$queryRaw<WorkRow[]>(Prisma.sql`
        SELECT e.actor_id::text AS "actorId", 'audit' AS source, e.action, COUNT(*)::int AS count
        FROM admin_audit_log e WHERE ${during} AND e.action NOT LIKE 'auth.%'
        GROUP BY e.actor_id, e.action
        UNION ALL
        SELECT e.actor_id::text, 'order', 'order', COUNT(*)::int
        FROM order_events e WHERE ${during} AND e.actor_id IS NOT NULL GROUP BY e.actor_id
        UNION ALL
        SELECT e.actor_id::text, 'stock', 'stock', COUNT(*)::int
        FROM stock_movements e WHERE ${during} AND e.actor_id IS NOT NULL GROUP BY e.actor_id`);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in TeamRepository.countWork');
      return null;
    }
  }

  /**
   * Median minutes from placed to confirmed, and from confirmed to dispatched with picking in
   * between, for the steps staff took in the period. An online order confirms itself once paid, with
   * no actor, so that step says nothing about the team and is left out. An order switched to cash
   * is placed twice; the later one is when staff could first confirm it. A cash order paid online
   * after it was confirmed has a second confirmed event too, and that one is not counted from.
   */
  async measureSpeed(from: Date, to: Date): Promise<OrderSpeedRow | null> {
    try {
      const median = (status: OrderStatus): Prisma.Sql => Prisma.sql`
        (percentile_cont(0.5) WITHIN GROUP (ORDER BY w.minutes)
          FILTER (WHERE w.step = ${status}))::float8`;
      const [row] = await this.prisma.$queryRaw<OrderSpeedRow[]>(Prisma.sql`
        SELECT ${median(OrderStatus.CONFIRMED)} AS "confirmMinutes",
          ${median(OrderStatus.DISPATCHED)} AS "dispatchMinutes"
        FROM (
          SELECT e.to_status::text AS step,
            EXTRACT(EPOCH FROM e.created_at - MAX(b.created_at)) / 60 AS minutes
          FROM order_events e
          JOIN order_events b ON b.order_id = e.order_id
            AND b.to_status::text = CASE e.to_status::text
              WHEN ${OrderStatus.CONFIRMED} THEN ${OrderStatus.PLACED}
              ELSE ${OrderStatus.CONFIRMED} END
            AND (b.to_status::text = ${OrderStatus.PLACED}
              OR b.from_status IS DISTINCT FROM b.to_status)
          WHERE ${within(HAPPENED_AT, from, to)} AND e.actor_id IS NOT NULL AND (
            (e.from_status::text = ${OrderStatus.PLACED}
              AND e.to_status::text = ${OrderStatus.CONFIRMED})
            OR e.to_status::text = ${OrderStatus.DISPATCHED}
          )
          GROUP BY e.id
        ) w`);

      return row;
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in TeamRepository.measureSpeed');
      return null;
    }
  }

  /** How many orders each person confirmed and dispatched, whoever moved the most first. */
  async countMoves(from: Date, to: Date): Promise<StaffSpeedRow[] | null> {
    try {
      const moved = (status: OrderStatus): Prisma.Sql =>
        Prisma.sql`(COUNT(*) FILTER (WHERE e.to_status::text = ${status}))::int`;

      return await this.prisma.$queryRaw<StaffSpeedRow[]>(Prisma.sql`
        SELECT u.id::text AS id, COALESCE(u.full_name, u.email) AS name,
          ${moved(OrderStatus.CONFIRMED)} AS confirmed, ${moved(OrderStatus.DISPATCHED)} AS dispatched
        FROM order_events e JOIN users u ON u.id = e.actor_id
        WHERE ${within(HAPPENED_AT, from, to)}
          AND e.to_status::text IN (${OrderStatus.CONFIRMED}, ${OrderStatus.DISPATCHED})
        GROUP BY u.id
        ORDER BY COUNT(*) DESC, name, u.id`);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in TeamRepository.countMoves');
      return null;
    }
  }

  /** How often each action was audited in the period. An action that was not is not in the map. */
  async countActions(
    actions: readonly string[],
    from: Date,
    to: Date,
  ): Promise<ReadonlyMap<string, number> | null> {
    try {
      const rows = await this.prisma.adminAuditLog.groupBy({
        by: ['action'],
        where: { action: { in: [...actions] }, createdAt: { gte: from, lt: to } },
        _count: true,
      });

      return new Map(rows.map(({ action, _count }) => [action, _count]));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in TeamRepository.countActions');
      return null;
    }
  }

  /** Staff invitations someone could still accept. */
  async countOpenInvitations(now: Date): Promise<number | null> {
    try {
      return await this.prisma.staffInvitation.count({
        where: { status: StaffInvitationStatus.PENDING, expiresAt: { gt: now } },
      });
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in TeamRepository.countOpenInvitations',
      );
      return null;
    }
  }
}
