import type { StorefrontLocale } from '../../i18n/messages';

type Translated = Record<StorefrontLocale, string>;

/** Who runs the shop and how to reach them. `null` until it is known: a page leaves it out. */
export interface ShopDetails {
  /** As people here write it, like "01712345678". */
  phone: string | null;
  /** Whether that number answers on WhatsApp too. */
  hasWhatsApp: boolean;
  email: string | null;
  hours: Translated | null;
  address: Translated | null;
  legalName: Translated | null;
  tradeLicence: string | null;
  /** The Digital Business Identification number from the Ministry of Commerce. */
  dbid: string | null;
}

/**
 * The shop's real details, shown on the contact page. Never fill one in with a guess: customers
 * act on them. Fill them in before the shop opens (deploy/vm/RUNBOOK.md, "Launch day").
 */
export const SHOP_DETAILS: Readonly<ShopDetails> = {
  phone: null,
  hasWhatsApp: false,
  email: 'support@barakahstore.org',
  hours: null,
  address: null,
  legalName: null,
  tradeLicence: null,
  dbid: null,
};
