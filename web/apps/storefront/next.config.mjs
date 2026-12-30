import createNextIntlPlugin from 'next-intl/plugin';

/** Points next-intl at `i18n/request.ts`, its default location. */
const withNextIntl = createNextIntlPlugin();

/**
 * A browser that has seen the site once uses https alone for a year. Not `includeSubDomains`: a
 * mail provider's link domain may answer under this name without a certificate. Browsers ignore
 * the header over plain http, so local work is unaffected. The per-request policy is in proxy.ts.
 */
const HTTPS_ONLY = { key: 'Strict-Transport-Security', value: 'max-age=31536000' };

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  headers: async () => [{ source: '/:path*', headers: [HTTPS_ONLY] }],
};

export default withNextIntl(nextConfig);
