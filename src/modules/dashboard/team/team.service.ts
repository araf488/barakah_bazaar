import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ErrorMessages } from '../../../common/constants/error-messages.constants';
import { ServiceResponse, serviceFail, serviceOk } from '../../../common/types/service-response';
import { AdminAuditActions } from '../../admin/admin.constants';
import { toPeriodDto } from '../business/metric';
import { DashboardMessages, DashboardRange } from '../dashboard.constants';
import { resolvePeriod } from '../period';
import {
  ActivityKind,
  ActivityKindByAction,
  ActivitySource,
  SecurityRange,
  TeamConstants,
} from './team.constants';
import {
  DoneTodayDto,
  OrderSpeedDto,
  SecurityDto,
  StaffReportDto,
  TeamMemberDto,
} from './team.dto';
import {
  OrderSpeedRow,
  StaffSpeedRow,
  TeamMemberRow,
  TeamRepository,
  WorkRow,
} from './team.repository';

const MINUTE_MS = 60_000;

const SECURITY_ACTIONS = [
  AdminAuditActions.AuthLoginFailed,
  AdminAuditActions.AuthMfaFailed,
  AdminAuditActions.AuthNewDevice,
  AdminAuditActions.AuthStaffMfaDisabled,
  AdminAuditActions.AuthStaffMfaEnabled,
  AdminAuditActions.AuthSettingsUpdated,
];

/** Which count of "done today" each kind of work adds to. Signing in adds to none. */
const DONE_AS: Readonly<Record<Exclude<ActivityKind, 'sign-in'>, keyof DoneTodayDto>> = {
  orders: 'orders',
  payments: 'payments',
  catalog: 'catalog',
  promotions: 'promotions',
  reviews: 'reviews',
  stock: 'stock',
  staff: 'other',
};

const NOTHING_DONE: Readonly<DoneTodayDto> = {
  orders: 0,
  payments: 0,
  catalog: 0,
  promotions: 0,
  reviews: 0,
  stock: 0,
  other: 0,
};

/** Who is here, what they did, how fast orders move, and what to watch in sign-ins. */
@Injectable()
export class TeamService {
  constructor(
    private readonly repository: TeamRepository,
    @InjectPinoLogger(TeamService.name) private readonly logger: PinoLogger,
  ) {}

  async getStaff(range: DashboardRange): Promise<ServiceResponse<StaffReportDto>> {
    try {
      const now = new Date();
      const period = resolvePeriod(range, now);
      const [team, work, speed, moves, actions, openInvitations] = await Promise.all([
        this.repository.findTeam(),
        this.repository.countWork(resolvePeriod('today', now).from, now),
        this.repository.measureSpeed(period.from, period.to),
        this.repository.countMoves(period.from, period.to),
        this.repository.countActions(SECURITY_ACTIONS, resolvePeriod(SecurityRange, now).from, now),
        this.repository.countOpenInvitations(now),
      ]);

      if (
        team === null ||
        work === null ||
        speed === null ||
        moves === null ||
        actions === null ||
        openInvitations === null
      ) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, DashboardMessages.Unavailable);
      }

      const done = TeamService.doneByPerson(work);
      return serviceOk({
        period: toPeriodDto(period),
        team: team.map((row) => TeamService.toMember(row, done.get(row.id), now)),
        speed: TeamService.toSpeed(speed, moves),
        security: TeamService.toSecurity(actions, openInvitations),
      });
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in TeamService.getStaff');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  private static doneByPerson(work: readonly WorkRow[]): Map<string, DoneTodayDto> {
    const done = new Map<string, DoneTodayDto>();
    for (const { actorId, source, action, count } of work) {
      const theirs = done.get(actorId) ?? { ...NOTHING_DONE };
      theirs[TeamService.doneAs(source, action)] += count;
      done.set(actorId, theirs);
    }
    return done;
  }

  private static doneAs(source: ActivitySource, action: string): keyof DoneTodayDto {
    if (source !== 'audit') {
      return source === 'order' ? 'orders' : 'stock';
    }
    const kinds: Readonly<Partial<Record<string, ActivityKind>>> = ActivityKindByAction;
    const kind = kinds[action];
    return kind === undefined || kind === 'sign-in' ? 'other' : DONE_AS[kind];
  }

  private static toMember(
    { liveAt, lastActiveAt, ...person }: TeamMemberRow,
    today: DoneTodayDto | undefined,
    now: Date,
  ): TeamMemberDto {
    const activeSince = now.getTime() - TeamConstants.ActiveWithinMinutes * MINUTE_MS;
    return {
      ...person,
      activeNow: liveAt !== null && liveAt.getTime() >= activeSince,
      lastActiveAt: lastActiveAt?.toISOString() ?? null,
      today: today ?? { ...NOTHING_DONE },
    };
  }

  private static toSpeed(speed: OrderSpeedRow, perStaff: StaffSpeedRow[]): OrderSpeedDto {
    const whole = (minutes: number | null): number | null =>
      minutes === null ? null : Math.round(minutes);
    return {
      confirmMinutes: whole(speed.confirmMinutes),
      dispatchMinutes: whole(speed.dispatchMinutes),
      perStaff,
    };
  }

  private static toSecurity(
    actions: ReadonlyMap<string, number>,
    openInvitations: number,
  ): SecurityDto {
    const times = (action: string): number => actions.get(action) ?? 0;
    return {
      failedSignIns: times(AdminAuditActions.AuthLoginFailed),
      failedMfa: times(AdminAuditActions.AuthMfaFailed),
      newDevices: times(AdminAuditActions.AuthNewDevice),
      mfaTurnedOff: times(AdminAuditActions.AuthStaffMfaDisabled),
      settingsChanged:
        times(AdminAuditActions.AuthSettingsUpdated) + times(AdminAuditActions.AuthStaffMfaEnabled),
      openInvitations,
    };
  }
}
