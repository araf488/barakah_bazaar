import { createHash, createHmac } from 'node:crypto';

const ALGORITHM = 'AWS4-HMAC-SHA256';
const SERVICE = 's3';
const TERMINATOR = 'aws4_request';
const KEY_PREFIX = 'AWS4';
/** The body is not known when the address is signed, and S3 has this word for saying so. */
const UNSIGNED_PAYLOAD = 'UNSIGNED-PAYLOAD';

export interface PresignRequest {
  method: 'GET' | 'PUT' | 'DELETE';
  /** The object's address on the S3 API, its path already percent-encoded. */
  url: URL;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  expiresInSeconds: number;
  now: Date;
  /** Headers the caller must send exactly as given, by lower-case name. `host` is always signed. */
  headers?: Readonly<Record<string, string>>;
}

const sha256Hex = (text: string): string => createHash('sha256').update(text).digest('hex');

const hmac = (key: string | Buffer, text: string): Buffer =>
  createHmac('sha256', key).update(text).digest();

/** RFC 3986 encoding, which AWS signs with; `encodeURIComponent` leaves five characters alone. */
export const encodeRfc3986 = (text: string): string =>
  encodeURIComponent(text).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );

/** 2013-05-24T00:00:00.000Z becomes 20130524T000000Z. */
const amzDate = (now: Date): string => now.toISOString().replace(/[-:]|\.\d{3}/g, '');

const signingKey = (secret: string, day: string, region: string): Buffer =>
  [region, SERVICE, TERMINATOR].reduce<Buffer>(
    (key, part) => hmac(key, part),
    hmac(`${KEY_PREFIX}${secret}`, day),
  );

/**
 * Signs an S3 request into its address (AWS Signature Version 4, query-string form), which R2
 * accepts too. Written out rather than taken from the AWS SDK: the shop makes two
 * kinds of call, and the SDK is dozens of packages. Checked against the worked example AWS publishes.
 */
export const presignS3Url = (request: PresignRequest): string => {
  const { method, url, region, now } = request;
  const timestamp = amzDate(now);
  const day = timestamp.slice(0, 8);
  const scope = [day, region, SERVICE, TERMINATOR].join('/');
  const headers = Object.entries({ ...request.headers, host: url.host }).sort(([a], [b]) =>
    a < b ? -1 : 1,
  );
  const signedHeaders = headers.map(([name]) => name).join(';');

  // Already in the alphabetical order the signature needs.
  const query = [
    ['X-Amz-Algorithm', ALGORITHM],
    ['X-Amz-Credential', `${request.accessKeyId}/${scope}`],
    ['X-Amz-Date', timestamp],
    ['X-Amz-Expires', String(request.expiresInSeconds)],
    ['X-Amz-SignedHeaders', signedHeaders],
  ]
    .map(([name, value]) => `${name}=${encodeRfc3986(value)}`)
    .join('&');

  const canonicalRequest = [
    method,
    url.pathname,
    query,
    ...headers.map(([name, value]) => `${name}:${value.trim()}`),
    '',
    signedHeaders,
    UNSIGNED_PAYLOAD,
  ].join('\n');
  const toSign = [ALGORITHM, timestamp, scope, sha256Hex(canonicalRequest)].join('\n');
  const signature = hmac(signingKey(request.secretAccessKey, day, region), toSign).toString('hex');

  return `${url.origin}${url.pathname}?${query}&X-Amz-Signature=${signature}`;
};
