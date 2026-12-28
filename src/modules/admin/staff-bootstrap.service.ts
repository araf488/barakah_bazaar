import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { StaffInvitation, StaffInvitationStatus } from '../../infra/prisma/prisma-client';
import { AppConfigService } from '../../config';
import { AuthRepository } from '../auth/auth.repository';
import { AdminConstants } from './admin.constants';
import { StaffInvitationRepository } from './staff-invitation.repository';
import { hashInvitationToken } from './staff-invitation.token';

/** The operator's bootstrap request, read from BOOTSTRAP_SUPER_ADMIN_EMAIL / _TOKEN. */
interface BootstrapRequest {
  readonly email: string;
  readonly tokenHash: string;
}

/**
 * Recovers a deployment where no staff member can sign in.
 *
 * Every staff account comes from an invitation, and only a SUPER_ADMIN can send one, so a
 * deployment that never had one (or lost the only one) has no way in from the website. With
 * `BOOTSTRAP_SUPER_ADMIN_EMAIL` and `BOOTSTRAP_SUPER_ADMIN_TOKEN` set, start-up opens a
 * SUPER_ADMIN invitation for that address whose token is the configured value. The operator
 * then opens `/admin/accept-invitation?token=<value>`, chooses a password and enrols MFA through
 * the normal accept flow.
 *
 * **The token is the operator's own secret, not generated here.** Nothing has to be emailed or
 * logged, so this works with `EMAIL_PROVIDER=noop`, and no credential ever reaches a log line.
 * Anyone able to set these variables can already read the database, so they grant nothing new.
 *
 * Idempotent across restarts, and it never blocks start-up: every outcome is a log line.
 * - The address already has an account: nothing to do (remove the variables).
 * - This token's invitation is open: nothing to do.
 * - This token was already used, or its invitation expired: refuses; set a new token.
 * - A staff member's invitation is open for the address: refuses, so their grant is not replaced.
 * - An older bootstrap invitation is open: it is rotated onto this token.
 * - Otherwise: a new bootstrap invitation is opened.
 */
@Injectable()
export class StaffBootstrapService implements OnApplicationBootstrap {
  constructor(
    private readonly repository: StaffInvitationRepository,
    private readonly users: AuthRepository,
    @Inject(ConfigService) private readonly config: AppConfigService,
    @InjectPinoLogger(StaffBootstrapService.name) private readonly logger: PinoLogger,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.ensureBootstrapInvitation();
  }

  /** Brings the bootstrap invitation in line with configuration. Never throws. */
  async ensureBootstrapInvitation(): Promise<void> {
    const request = this.readRequest();
    if (!request) {
      return;
    }

    try {
      if (await this.isSettled(request)) {
        return;
      }

      await this.openInvitation(request);
    } catch (error) {
      // Neither the token nor its hash is logged: together with the address they are a grant.
      this.logger.error(
        { err: error, email: request.email },
        'Exception occurred in StaffBootstrapService.ensureBootstrapInvitation',
      );
    }
  }

  /** Null when the operator has not asked for a bootstrap; the schema forbids half of one. */
  private readRequest(): BootstrapRequest | null {
    const email = this.config.get('BOOTSTRAP_SUPER_ADMIN_EMAIL', { infer: true });
    const token = this.config.get('BOOTSTRAP_SUPER_ADMIN_TOKEN', { infer: true });

    if (!email || !token) {
      return null;
    }

    return { email: email.toLowerCase(), tokenHash: hashInvitationToken(token) };
  }

  /** True when there is nothing to open: an account exists, or this token is open or spent. */
  private async isSettled(request: BootstrapRequest): Promise<boolean> {
    const account = await this.users.findByEmail(request.email);

    if (account === null) {
      this.logger.error(
        { email: request.email },
        'Bootstrap skipped: could not look up the account',
      );
      return true;
    }

    if (account) {
      this.logger.info(
        { email: request.email, userId: account.id },
        'Bootstrap not needed: the address already has an account. Remove BOOTSTRAP_SUPER_ADMIN_*',
      );
      return true;
    }

    const existing = await this.repository.findByTokenHash(request.tokenHash);

    if (existing === null) {
      this.logger.error({ email: request.email }, 'Bootstrap skipped: could not look up the token');
      return true;
    }

    return existing !== undefined && this.reportExisting(existing);
  }

  /** Logs what the invitation already holding this token means for the operator. */
  private reportExisting(invitation: StaffInvitation): true {
    if (StaffBootstrapService.isOpen(invitation)) {
      this.logger.info(
        { invitationId: invitation.id, expiresAt: invitation.expiresAt.toISOString() },
        'Bootstrap invitation is open: take it up at /admin/accept-invitation',
      );
    } else {
      this.logger.warn(
        { invitationId: invitation.id, status: invitation.status },
        'Bootstrap token was already used or has expired: set a new BOOTSTRAP_SUPER_ADMIN_TOKEN',
      );
    }

    return true;
  }

  /** Rotates an older bootstrap invitation onto this token, or opens a new one. */
  private async openInvitation(request: BootstrapRequest): Promise<void> {
    const open = await this.repository.findOpenForEmail(request.email);

    if (open === null) {
      this.logger.error(
        { email: request.email },
        'Bootstrap skipped: could not look up invitations',
      );
      return;
    }

    if (open && open.invitedBy !== null && StaffBootstrapService.isOpen(open)) {
      this.logger.warn(
        { email: request.email, invitationId: open.id },
        'Bootstrap skipped: a staff member already invited this address',
      );
      return;
    }

    const data = { tokenHash: request.tokenHash, expiresAt: StaffBootstrapService.deadline() };
    const issued =
      open && open.invitedBy === null
        ? await this.repository.rotateBootstrap(open.id, data)
        : await this.repository.createBootstrap({ email: request.email, ...data });

    if (!issued) {
      this.logger.error({ email: request.email }, 'Bootstrap invitation could not be opened');
      return;
    }

    this.logger.warn(
      { email: request.email, invitationId: issued.id, expiresAt: issued.expiresAt.toISOString() },
      'Bootstrap SUPER_ADMIN invitation opened: take it up at /admin/accept-invitation',
    );
  }

  private static isOpen(invitation: StaffInvitation): boolean {
    return (
      invitation.status === StaffInvitationStatus.PENDING &&
      invitation.expiresAt.getTime() > Date.now()
    );
  }

  private static deadline(): Date {
    return new Date(Date.now() + AdminConstants.InvitationValidDays * 24 * 60 * 60 * 1000);
  }
}
