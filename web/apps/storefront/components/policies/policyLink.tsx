import { ExternalLink } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { Link } from '../../i18n/navigation';

function PolicyLink({ href, children }: { href: string; children: ReactNode }) {
  const t = useTranslations('shell');
  return (
    <Link
      href={href}
      target="_blank"
      className="inline-block py-1 font-semibold text-brand underline underline-offset-4"
    >
      {children}
      <ExternalLink
        aria-hidden="true"
        size={12}
        className="ml-1 inline-block align-baseline"
      />{' '}
      <span className="sr-only">({t('newTab')})</span>
    </Link>
  );
}

/**
 * Draws a tag in a form's small print as a link to a policy. It opens in a new tab, so that what
 * was typed into the form is still there afterwards.
 */
export const policyLink = (href: string) =>
  function renderPolicyLink(chunks: ReactNode) {
    return <PolicyLink href={href}>{chunks}</PolicyLink>;
  };
