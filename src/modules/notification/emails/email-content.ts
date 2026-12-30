import { Language } from '../../../infra/prisma/prisma-client';

/** A label and what it says, such as "Payment" and "Cash on delivery". */
export interface EmailFact {
  readonly label: string;
  readonly value: string;
}

export interface EmailReceiptLine {
  readonly name: string;
  readonly detail: string;
  readonly amount: string;
}

/** One piece of an email, in plain words. The renderer escapes and lays it out. */
export type EmailBlock =
  | { readonly kind: 'text'; readonly text: string }
  /** `lead` stands above the address in the plain-text version, where there is no button. */
  | {
      readonly kind: 'button';
      readonly label: string;
      readonly link: string;
      readonly lead: string;
    }
  | { readonly kind: 'code'; readonly code: string; readonly lead: string }
  /** Something the reader may have to act on, such as "If this was not you". */
  | { readonly kind: 'warning'; readonly title: string; readonly text: string }
  | { readonly kind: 'note'; readonly text: string }
  | { readonly kind: 'facts'; readonly facts: readonly EmailFact[] }
  | {
      readonly kind: 'receipt';
      readonly title: string;
      readonly lines: readonly EmailReceiptLine[];
      /** Stands for the lines left out of a very long receipt. */
      readonly more: string | null;
      readonly totals: readonly EmailFact[];
      readonly total: EmailFact;
    };

/** Who an email is for. */
export interface EmailRecipient {
  readonly to: string;
  readonly language: Language;
  /** The account's full name, or an empty string. */
  readonly fullName: string;
}

/** What an email says, in the recipient's language. Nothing here is HTML. */
export interface EmailWords {
  readonly subject: string;
  /** The line a mail client shows beside the subject, before the email is opened. */
  readonly preheader: string;
  /** The heading's two lines; the second is set in gold, as on the storefront. */
  readonly heading: readonly [string, string];
  readonly blocks: readonly EmailBlock[];
}
