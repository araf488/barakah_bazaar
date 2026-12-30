import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PinoLogger } from 'nestjs-pino';
import { AuthModule } from '../auth/auth.module';
import { AdminCatalogQueryController } from './admin-catalog-query.controller';
import { AdminCatalogQueryRepository } from './admin-catalog-query.repository';
import { AdminCatalogQueryService } from './admin-catalog-query.service';
import { AdminCatalogController } from './admin-catalog.controller';
import { AdminCatalogRepository } from './admin-catalog.repository';
import { AdminCatalogService } from './admin-catalog.service';
import { AdminCategoryImageController } from './admin-category-image.controller';
import { AdminCategoryImageService } from './admin-category-image.service';
import { AdminImageService } from './admin-image.service';
import { AdminImportService } from './admin-import.service';
import { AdminUserController } from './admin-user.controller';
import { AdminUserRepository } from './admin-user.repository';
import { AdminUserService } from './admin-user.service';
import { AdminController } from './admin.controller';
import { AuditLogRepository } from './audit-log.repository';
import { AuditLogService } from './audit-log.service';
import { AuthSettingsAdminController } from './auth-settings-admin.controller';
import { AuthSettingsAdminRepository } from './auth-settings-admin.repository';
import { AuthSettingsAdminService } from './auth-settings-admin.service';
import { CustomerAccountDependencies } from './customer-account.dependencies';
import { createEmailSender } from '../notification/gateways/email-sender.factory';
import { AdminTokens } from './admin.constants';
import { PictureFilesService } from './picture-files.service';
import { RecordNamesRepository } from './record-names.repository';
import {
  StaffInvitationAcceptController,
  StaffInvitationController,
} from './staff-invitation.controller';
import { StaffBootstrapService } from './staff-bootstrap.service';
import { StaffInvitationAcceptService } from './staff-invitation-accept.service';
import { StaffInvitationRepository } from './staff-invitation.repository';
import { StaffInvitationService } from './staff-invitation.service';
import { StaffProfileController } from './staff-profile.controller';
import { StaffProfileRepository } from './staff-profile.repository';
import { StaffProfileService } from './staff-profile.service';

/**
 * Backoffice: the audit trail, catalog write-side, account management, staff invitations and
 * the auth settings.
 *
 * Exports AuditLogService because every module that performs a staff write appends to the
 * same trail — a second log would defeat the point of having one.
 *
 * The email sender is bound here rather than imported from NotificationModule, matching how
 * that module binds its own SMS gateway: invitations and order updates are different
 * audiences, and a deployment may well want a different from-address for each.
 */
@Module({
  imports: [AuthModule],
  controllers: [
    AdminController,
    AdminCatalogController,
    AdminCategoryImageController,
    AdminCatalogQueryController,
    AdminUserController,
    StaffInvitationController,
    StaffInvitationAcceptController,
    AuthSettingsAdminController,
    StaffProfileController,
  ],
  providers: [
    AuditLogService,
    AuditLogRepository,
    RecordNamesRepository,
    AdminCatalogService,
    AdminCatalogRepository,
    AdminCatalogQueryService,
    AdminCatalogQueryRepository,
    AdminImportService,
    AdminImageService,
    AdminCategoryImageService,
    PictureFilesService,
    AdminUserService,
    AdminUserRepository,
    CustomerAccountDependencies,
    StaffInvitationService,
    StaffInvitationAcceptService,
    StaffInvitationRepository,
    StaffProfileService,
    StaffProfileRepository,
    // Opens the operator's SUPER_ADMIN invitation at start-up when BOOTSTRAP_SUPER_ADMIN_* is set.
    StaffBootstrapService,
    // AuthSettingsService itself comes from AuthModule's export — the one factory-built
    // instance, so the cache a write invalidates is the cache the guards read.
    AuthSettingsAdminService,
    AuthSettingsAdminRepository,
    {
      provide: AdminTokens.EmailSender,
      inject: [ConfigService, PinoLogger],
      useFactory: createEmailSender,
    },
  ],
  exports: [AuditLogService, AuditLogRepository, RecordNamesRepository, AdminCatalogRepository],
})
export class AdminModule {}
