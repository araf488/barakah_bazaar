import type { StorefrontLocale } from '../../i18n/messages';

/** Pages a policy may send its reader to. */
export type PolicyTarget = 'contact' | 'refunds' | 'terms' | 'orders' | 'account' | 'security';

/** A paragraph, a list, or a link on a line of its own. */
export type PolicyBlock = string | readonly string[] | { to: PolicyTarget; text: string };

export interface PolicySection {
  /** The section's address on the page, the same in both languages. */
  id: string;
  heading: string;
  blocks: readonly PolicyBlock[];
}

export interface PolicyText {
  title: string;
  /** What a search result says under the title. */
  description: string;
  intro: string;
  sections: readonly PolicySection[];
}

/**
 * One policy page in both languages. The words live here and not in `messages/`: every page sends
 * those label files to the browser, and these are long and only ever drawn on the server.
 */
export interface Policy {
  path: string;
  /** The day the wording last changed, as `YYYY-MM-DD`. Change it with the words. */
  updatedOn: string;
  text: Record<StorefrontLocale, PolicyText>;
}
