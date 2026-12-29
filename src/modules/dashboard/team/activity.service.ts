import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ErrorMessages } from '../../../common/constants/error-messages.constants';
import { ServiceResponse, serviceFail, serviceOk } from '../../../common/types/service-response';
import { RecordNames, RecordNamesRepository } from '../../admin/record-names.repository';
import { DashboardMessages } from '../dashboard.constants';
import { decodeCursor, encodeCursor } from './activity-cursor';
import { ActivityRepository, ActivityRow } from './activity.repository';
import { TeamMessages } from './team.constants';
import { ActivityDto, ActivityPageDto, ActivityQueryDto } from './team.dto';

/** The activity feed: who did what, to what, and when. */
@Injectable()
export class ActivityService {
  constructor(
    private readonly repository: ActivityRepository,
    private readonly recordNames: RecordNamesRepository,
    @InjectPinoLogger(ActivityService.name) private readonly logger: PinoLogger,
  ) {}

  async getFeed(query: ActivityQueryDto): Promise<ServiceResponse<ActivityPageDto>> {
    try {
      const after = query.cursor === undefined ? null : decodeCursor(query.cursor);
      if (query.cursor !== undefined && after === null) {
        return serviceFail(HttpStatus.BAD_REQUEST, TeamMessages.UnknownCursor);
      }

      // One more than asked for says whether there is an older page.
      const rows = await this.repository.findPage(
        { after, actorId: query.actorId ?? null, kind: query.kind ?? null },
        query.limit + 1,
      );
      const shown = rows?.slice(0, query.limit) ?? [];
      const names = rows === null ? null : await this.recordNames.findNames(shown);

      if (rows === null || names === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, DashboardMessages.Unavailable);
      }

      return serviceOk({
        items: shown.map((row) => ActivityService.toActivity(row, names)),
        nextCursor: rows.length > shown.length ? encodeCursor(shown[shown.length - 1]) : null,
      });
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in ActivityService.getFeed');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  private static toActivity(row: ActivityRow, names: RecordNames): ActivityDto {
    const target = row.targetId === null ? undefined : names.get(row.targetId);
    return {
      id: row.id,
      source: row.source,
      at: row.at.toISOString(),
      actorId: row.actorId,
      actorName: row.actorName,
      action: row.action,
      targetType: target?.type ?? row.targetType,
      targetId: target?.id ?? row.targetId,
      targetLabel: target?.label ?? null,
      quantity: row.quantity,
    };
  }
}
