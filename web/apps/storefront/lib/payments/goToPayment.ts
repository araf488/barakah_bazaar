import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';

import type { StorefrontLocale } from '../../i18n/messages';
import { rememberReturnLocale } from './returnLocale';

/** Sends the browser to the provider's page, remembering the language to come back in. */
export const goToPayment = async (paymentUrl: string): Promise<never> => {
  rememberReturnLocale(await cookies(), (await getLocale()) as StorefrontLocale);
  return redirect(paymentUrl);
};
