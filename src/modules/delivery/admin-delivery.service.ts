import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  ErrorMessageTemplates,
  ErrorMessages,
  formatMessage,
} from '../../common/constants/error-messages.constants';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { DeliverySlot } from '../../infra/prisma/prisma-client';
import { ServiceResponse, serviceFail, serviceOk } from '../../common/types/service-response';
import { AuthService } from '../auth/auth.service';
import { AdminAuditActions, AdminAuditEntities } from '../admin/admin.constants';
import { AuditLogWriteData } from '../admin/audit-log.repository';
import { GeoService } from '../geo/geo.service';
import { DeliveryConstants, DeliveryMessages } from './delivery.constants';
import { DeliveryMapper } from './delivery.mapper';
import {
  AuditBuilder,
  DeliveryRepository,
  SlotSaveResult,
  SlotWithOrders,
  SlotWriteData,
  ZoneSaveResult,
  ZoneWithRules,
  ZoneWriteData,
} from './delivery.repository';
import { CreateZoneDto, DeliveryZoneDto, UpdateZoneDto, ZoneRuleDto } from './dto/delivery.dto';
import { CreateSlotDto, DeliverySlotDto, UpdateSlotDto } from './dto/slot.dto';
import { refuseBrokenPromise, refuseIncoherentSlot } from './slot-rules';
import { refuseLosingDefault, refuseMalformedRules, RuleSpec } from './zone-rules';

/**
 * Managing delivery pricing.
 *
 * Two rules are enforced here rather than trusted to whoever fills the form. Every place named
 * in a rule is validated against the geography dataset, because a typo'd district would never
 * match and would quietly bill everyone there the default rate. And a zone claiming a place
 * another zone already holds is refused, because two matching rules of equal specificity make
 * the price depend on row order.
 *
 * What depends on the stored record is decided in the repository's transaction, by the rules in
 * `zone-rules.ts` and `slot-rules.ts`, so nothing can change between the check and the write.
 */
@Injectable()
export class AdminDeliveryService {
  constructor(
    private readonly repository: DeliveryRepository,
    private readonly geo: GeoService,
    private readonly authService: AuthService,
    @InjectPinoLogger(AdminDeliveryService.name) private readonly logger: PinoLogger,
  ) {}

  async list(activeOnly: boolean): Promise<ServiceResponse<DeliveryZoneDto[]>> {
    try {
      const zones = await this.repository.findAll(activeOnly);

      if (zones === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, DeliveryMessages.Unavailable);
      }

      return serviceOk(zones.map((zone) => DeliveryMapper.toZoneDto(zone)));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in AdminDeliveryService.list');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async create(
    actor: AuthenticatedUser,
    dto: CreateZoneDto,
  ): Promise<ServiceResponse<DeliveryZoneDto>> {
    try {
      const staff = await this.authService.resolveActiveUserId(actor);
      if (!staff.ok) {
        return staff;
      }

      const data = AdminDeliveryService.toNewZone(dto);
      if (data.isDefault && !data.isActive) {
        return serviceFail(HttpStatus.BAD_REQUEST, DeliveryMessages.DefaultZoneMustBeOn);
      }

      const rules = AdminDeliveryService.toRules(dto.rules ?? []);
      const refusal = this.refuseRules(rules);
      if (refusal) {
        return refusal;
      }

      return AdminDeliveryService.toZoneResponse(
        await this.repository.createZone(
          data,
          rules,
          AdminDeliveryService.zoneAudit(staff.data, actor),
        ),
      );
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in AdminDeliveryService.create');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async update(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateZoneDto,
  ): Promise<ServiceResponse<DeliveryZoneDto>> {
    try {
      const staff = await this.authService.resolveActiveUserId(actor);
      if (!staff.ok) {
        return staff;
      }

      const rules = dto.rules ? AdminDeliveryService.toRules(dto.rules) : null;
      const refusal = this.refuseRules(rules ?? []);
      if (refusal) {
        return refusal;
      }

      return AdminDeliveryService.toZoneResponse(
        await this.repository.updateZone(
          id,
          { data: AdminDeliveryService.toZoneChange(dto), rules },
          (current) =>
            refuseLosingDefault(current, {
              isDefault: dto.isDefault ?? current.isDefault,
              isActive: dto.isActive ?? current.isActive,
            }),
          AdminDeliveryService.zoneAudit(staff.data, actor),
        ),
      );
    } catch (error) {
      this.logger.error(
        { err: error, zoneId: id },
        'Exception occurred in AdminDeliveryService.update',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /** Every reason a zone's places cannot be accepted that needs no database to see. */
  private refuseRules(rules: RuleSpec[]): ServiceResponse<never> | null {
    const malformed = refuseMalformedRules(rules);
    if (malformed) {
      return malformed;
    }

    const unknown = rules.find((rule) => !this.placeExists(rule));
    if (!unknown) {
      return null;
    }

    this.logger.warn({ ...unknown }, 'Delivery rule named a place not in the geo dataset');
    return serviceFail(HttpStatus.BAD_REQUEST, DeliveryMessages.UnknownPlace);
  }

  private placeExists(rule: RuleSpec): boolean {
    if (rule.unit && rule.district) {
      return this.geo.validateChain(rule.division, rule.district, rule.unit).ok;
    }

    if (rule.district) {
      return this.geo.validateDistrict(rule.division, rule.district).ok;
    }

    return this.geo.validateDivision(rule.division).ok;
  }

  private static toRules(rules: ZoneRuleDto[]): RuleSpec[] {
    return rules.map((rule) => ({
      division: rule.division,
      district: rule.district ?? null,
      unit: rule.unit ?? null,
    }));
  }

  private static toNewZone(dto: CreateZoneDto): ZoneWriteData {
    return {
      nameEn: dto.nameEn,
      nameBn: dto.nameBn ?? null,
      feePoysha: BigInt(dto.feePoysha),
      freeAbovePoysha: AdminDeliveryService.toAmount(dto.freeAbovePoysha) ?? null,
      isDefault: dto.isDefault ?? false,
      isActive: dto.isActive ?? true,
      sortOrder: dto.sortOrder ?? 0,
    };
  }

  /** What was sent, and nothing else: an undefined field is left as it is. */
  private static toZoneChange(dto: UpdateZoneDto): Partial<ZoneWriteData> {
    return {
      nameEn: dto.nameEn,
      nameBn: dto.nameBn,
      feePoysha: dto.feePoysha === undefined ? undefined : BigInt(dto.feePoysha),
      freeAbovePoysha: AdminDeliveryService.toAmount(dto.freeAbovePoysha),
      isDefault: dto.isDefault ?? undefined,
      isActive: dto.isActive ?? undefined,
      sortOrder: dto.sortOrder ?? undefined,
    };
  }

  /** Null, which clears the amount, stays null; undefined, which leaves it, stays undefined. */
  private static toAmount(poysha: number | null | undefined): bigint | null | undefined {
    return typeof poysha === 'number' ? BigInt(poysha) : poysha;
  }

  private static toZoneResponse(result: ZoneSaveResult): ServiceResponse<DeliveryZoneDto> {
    if (result === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, DeliveryMessages.AuditTrailUnavailable);
    }

    switch (result.kind) {
      case 'saved':
        return serviceOk(DeliveryMapper.toZoneDto(result.zone));
      case 'refused':
        return result.refusal;
      case 'place-taken':
        return serviceFail(HttpStatus.CONFLICT, DeliveryMessages.PlaceAlreadyZoned);
      case 'no-zone':
        return AdminDeliveryService.notFound(DeliveryConstants.ZoneResourceName);
    }
  }

  private static zoneAudit(actorId: string, actor: AuthenticatedUser): AuditBuilder<ZoneWithRules> {
    return (before, after) => ({
      ...AdminDeliveryService.auditActor(actorId, actor),
      action: before ? AdminAuditActions.ZoneUpdated : AdminAuditActions.ZoneCreated,
      entityType: AdminAuditEntities.DeliveryZone,
      entityId: after.id,
      before: AdminDeliveryService.toJson(before),
      after: AdminDeliveryService.toJson(after),
      requestId: null,
    });
  }

  private static auditActor(
    actorId: string,
    actor: AuthenticatedUser,
  ): Pick<AuditLogWriteData, 'actorId' | 'actorEmail' | 'actorRole'> {
    return { actorId, actorEmail: actor.email ?? null, actorRole: actor.role };
  }

  /** Explicit BigInt replacer rather than the global hook main.ts installs. */
  private static toJson(record: ZoneWithRules | DeliverySlot | null): AuditLogWriteData['before'] {
    if (!record) {
      return undefined;
    }

    return JSON.parse(
      JSON.stringify(record, (_key, item: unknown) =>
        typeof item === 'bigint' ? Number(item) : item,
      ),
    ) as AuditLogWriteData['before'];
  }

  private static notFound(resource: string): ServiceResponse<never> {
    return serviceFail(
      HttpStatus.NOT_FOUND,
      formatMessage(ErrorMessageTemplates.NotFound, resource),
    );
  }

  async listSlots(): Promise<ServiceResponse<DeliverySlotDto[]>> {
    try {
      const slots = await this.repository.findAllSlots();

      if (slots === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, DeliveryMessages.Unavailable);
      }

      return serviceOk(slots.map((slot) => AdminDeliveryService.toSlotDto(slot)));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in AdminDeliveryService.listSlots');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async createSlot(
    actor: AuthenticatedUser,
    dto: CreateSlotDto,
  ): Promise<ServiceResponse<DeliverySlotDto>> {
    try {
      const staff = await this.authService.resolveActiveUserId(actor);
      if (!staff.ok) {
        return staff;
      }

      const data = AdminDeliveryService.toNewSlot(dto);
      const refusal = refuseIncoherentSlot(data);
      if (refusal) {
        return refusal;
      }

      return AdminDeliveryService.toSlotResponse(
        await this.repository.createSlot(data, AdminDeliveryService.slotAudit(staff.data, actor)),
      );
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in AdminDeliveryService.createSlot');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async updateSlot(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateSlotDto,
  ): Promise<ServiceResponse<DeliverySlotDto>> {
    try {
      const staff = await this.authService.resolveActiveUserId(actor);
      if (!staff.ok) {
        return staff;
      }

      const change = AdminDeliveryService.toSlotChange(dto);

      return AdminDeliveryService.toSlotResponse(
        await this.repository.updateSlot(
          id,
          change,
          (current) => AdminDeliveryService.refuseSlotChange(current, change),
          AdminDeliveryService.slotAudit(staff.data, actor),
        ),
      );
    } catch (error) {
      this.logger.error(
        { err: error, slotId: id },
        'Exception occurred in AdminDeliveryService.updateSlot',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /** Judges the window as it would be saved, since an edit may send one end of it only. */
  private static refuseSlotChange(
    current: SlotWithOrders,
    change: Partial<SlotWriteData>,
  ): ServiceResponse<never> | null {
    const next = {
      warehouseId: change.warehouseId ?? current.warehouseId,
      startMinute: change.startMinute ?? current.startMinute,
      endMinute: change.endMinute ?? current.endMinute,
      cutoffMinutes: change.cutoffMinutes ?? current.cutoffMinutes,
      daysOfWeek: change.daysOfWeek ?? current.daysOfWeek,
      supportsPerishable: change.supportsPerishable ?? current.supportsPerishable,
    };

    return refuseIncoherentSlot(next) ?? refuseBrokenPromise(current, next, current.openOrders);
  }

  private static toNewSlot(dto: CreateSlotDto): SlotWriteData {
    return {
      warehouseId: dto.warehouseId,
      labelEn: dto.labelEn,
      labelBn: dto.labelBn ?? null,
      startMinute: dto.startMinute,
      endMinute: dto.endMinute,
      daysOfWeek: dto.daysOfWeek,
      capacity: dto.capacity,
      cutoffMinutes: dto.cutoffMinutes ?? 0,
      supportsPerishable: dto.supportsPerishable ?? false,
      isActive: dto.isActive ?? true,
      sortOrder: dto.sortOrder ?? 0,
    };
  }

  /** What was sent, and nothing else: an undefined field is left as it is. */
  private static toSlotChange(dto: UpdateSlotDto): Partial<SlotWriteData> {
    return {
      warehouseId: dto.warehouseId,
      labelEn: dto.labelEn,
      labelBn: dto.labelBn,
      startMinute: dto.startMinute,
      endMinute: dto.endMinute,
      daysOfWeek: dto.daysOfWeek,
      capacity: dto.capacity,
      cutoffMinutes: dto.cutoffMinutes ?? undefined,
      supportsPerishable: dto.supportsPerishable ?? undefined,
      isActive: dto.isActive ?? undefined,
      sortOrder: dto.sortOrder ?? undefined,
    };
  }

  private static toSlotResponse(result: SlotSaveResult): ServiceResponse<DeliverySlotDto> {
    if (result === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, DeliveryMessages.AuditTrailUnavailable);
    }

    switch (result.kind) {
      case 'saved':
        return serviceOk(AdminDeliveryService.toSlotDto(result.slot));
      case 'refused':
        return result.refusal;
      case 'no-slot':
        return AdminDeliveryService.notFound(DeliveryConstants.SlotResourceName);
      case 'no-hub':
        return AdminDeliveryService.notFound(DeliveryConstants.HubResourceName);
    }
  }

  private static toSlotDto(slot: SlotWithOrders): DeliverySlotDto {
    return {
      id: slot.id,
      warehouseId: slot.warehouseId,
      labelEn: slot.labelEn,
      labelBn: slot.labelBn,
      startMinute: slot.startMinute,
      endMinute: slot.endMinute,
      daysOfWeek: slot.daysOfWeek,
      capacity: slot.capacity,
      cutoffMinutes: slot.cutoffMinutes,
      supportsPerishable: slot.supportsPerishable,
      isActive: slot.isActive,
      sortOrder: slot.sortOrder,
      openOrders: slot.openOrders,
    };
  }

  private static slotAudit(actorId: string, actor: AuthenticatedUser): AuditBuilder<DeliverySlot> {
    return (before, after) => ({
      ...AdminDeliveryService.auditActor(actorId, actor),
      action: before ? AdminAuditActions.SlotUpdated : AdminAuditActions.SlotCreated,
      entityType: AdminAuditEntities.DeliverySlot,
      entityId: after.id,
      before: AdminDeliveryService.toJson(before),
      after: AdminDeliveryService.toJson(after),
      requestId: null,
    });
  }
}
