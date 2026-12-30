/** Everything about a deployment that changes its policy. */
export interface CspContext {
  /** Fresh for every response; Next puts it on each inline script it writes. */
  nonce: string;
  /** `next dev`: React needs `eval`, styles are injected, and reloads come over a websocket. */
  isDev: boolean;
  /** The public address is https, so a stray http link may be upgraded. */
  isHttps: boolean;
  /** Where staff upload product images. */
  storageOrigin: string | undefined;
  /** The browser's API origin when it is not this one (`next dev` only). */
  apiOrigin: string | undefined;
}

const SELF = "'self'";
const NONE = "'none'";
const INLINE = "'unsafe-inline'";
const EVAL = "'unsafe-eval'";

/**
 * Where paying sends the browser. With JavaScript off, choosing to pay is a form post answered by
 * a redirect to one of these, and `form-action` covers where a form's redirects lead.
 */
const PAYMENT_PAGES = ['https://*.sslcommerz.com', 'https://*.bkash.com', 'https://*.bka.sh'];

/** Sources in order, without the ones this deployment does not have. */
const sources = (...values: (string | false | undefined)[]): string =>
  values.filter(Boolean).join(' ');

/**
 * The Content-Security-Policy of one page. An injected script does not run: an inline one lacks
 * the nonce, and a linked one may only come from this site.
 *
 * - `script-src` names `'self'` beside the nonce, without `'strict-dynamic'`, because Cloudflare
 *   adds same-origin scripts to pages (`/cdn-cgi/...`) that no nonce of ours can reach.
 * - `style-src-attr` allows `style="..."`: the portal's charts draw their bars with it.
 * - `img-src` allows any https image: pictures are kept at the storage provider's address,
 *   and an older one may still be at another.
 */
export const contentSecurityPolicy = (context: CspContext): string => {
  const { nonce, isDev, isHttps, storageOrigin, apiOrigin } = context;
  const directives: [name: string, value: string][] = [
    ['default-src', SELF],
    ['script-src', sources(SELF, `'nonce-${nonce}'`, isDev && EVAL)],
    ['style-src', sources(SELF, isDev && INLINE)],
    ['style-src-attr', INLINE],
    ['img-src', sources(SELF, 'data:', 'blob:', 'https:')],
    ['font-src', SELF],
    ['connect-src', sources(SELF, storageOrigin, apiOrigin, isDev && 'ws:')],
    ['form-action', sources(SELF, ...PAYMENT_PAGES)],
    ['frame-src', NONE],
    ['frame-ancestors', NONE],
    ['object-src', NONE],
    ['base-uri', SELF],
  ];
  const policy = directives.map(([name, value]) => `${name} ${value}`);
  return [...policy, ...(isHttps ? ['upgrade-insecure-requests'] : [])].join('; ');
};
