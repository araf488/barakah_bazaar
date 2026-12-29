import { PinoLogger } from 'nestjs-pino';
import { AppConfigService } from '../../../config';
import { EmailMessage, EmailSender } from '../ports/email-sender.port';
import { NoopEmailSender } from './noop-email.sender';
import { SmtpEmailSender } from './smtp-email.sender';

/**
 * Reports every send as failed, loudly.
 *
 * Returned when `EMAIL_PROVIDER` names a provider this build has no adapter for. A staff
 * invitation that reported success but never arrived would leave the invitee waiting on an
 * email nobody sent, and the operator with no reason to look.
 */
class UnavailableEmailSender implements EmailSender {
  constructor(
    private readonly provider: string,
    private readonly logger: PinoLogger,
  ) {}

  send(message: EmailMessage): Promise<boolean> {
    // Subject only. The body of an invitation carries a bearer token.
    this.logger.error(
      { provider: this.provider, to: message.to, subject: message.subject },
      'EMAIL_PROVIDER names a provider this build has no adapter for; message not sent',
    );
    return Promise.resolve(false);
  }
}

const EMAIL_OFF = 'noop';

/**
 * False only when the operator has deliberately turned email off, which is when staff have to be
 * told that nothing was sent and an invitation's token is handed over in the response instead.
 *
 * Read from configuration rather than sniffed off the bound adapter, and a provider this build has
 * no adapter for still counts as on. That is the safe direction: an invitation nobody received is
 * recoverable, a bearer credential in an API response is not.
 */
export const isEmailOn = (config: AppConfigService): boolean =>
  config.get('EMAIL_PROVIDER', { infer: true }) !== EMAIL_OFF;

/** Chooses the email adapter from `EMAIL_PROVIDER`. */
export const createEmailSender = (config: AppConfigService, logger: PinoLogger): EmailSender => {
  const provider = config.get('EMAIL_PROVIDER', { infer: true });

  if (!isEmailOn(config)) {
    return new NoopEmailSender(logger);
  }

  if (provider === 'smtp') {
    return new SmtpEmailSender(config, logger);
  }

  // resend is the documented roadmap; it has no adapter yet.
  return new UnavailableEmailSender(provider, logger);
};
