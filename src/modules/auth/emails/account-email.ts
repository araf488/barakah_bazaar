import { EmailRecipient } from '../../notification/emails/email-content';

/** Everything an email without a credential needs. `language` comes from `emailLanguageOf`. */
export type AccountEmailInput = EmailRecipient;

/** What the two emails that carry a link and a code need on top. */
export interface CredentialEmailInput extends AccountEmailInput {
  readonly link: string;
  readonly code: string;
}
