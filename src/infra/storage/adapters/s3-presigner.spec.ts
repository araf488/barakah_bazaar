import { PresignRequest, encodeRfc3986, presignS3Url } from './s3-presigner';

/**
 * The worked example in AWS's own documentation ("Authenticating Requests: Using Query
 * Parameters"), with the made-up credentials it uses. The expected signature is theirs.
 */
const AWS_EXAMPLE: PresignRequest = {
  method: 'GET',
  url: new URL('https://examplebucket.s3.amazonaws.com/test.txt'),
  region: 'us-east-1',
  accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
  secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
  expiresInSeconds: 86400,
  now: new Date('2013-05-24T00:00:00.000Z'),
};

const signatureOf = (request: PresignRequest): string | null =>
  new URL(presignS3Url(request)).searchParams.get('X-Amz-Signature');

describe('presignS3Url', () => {
  it('signs as AWS does, on the example AWS publishes', () => {
    expect(presignS3Url(AWS_EXAMPLE)).toBe(
      'https://examplebucket.s3.amazonaws.com/test.txt' +
        '?X-Amz-Algorithm=AWS4-HMAC-SHA256' +
        '&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request' +
        '&X-Amz-Date=20130524T000000Z' +
        '&X-Amz-Expires=86400' +
        '&X-Amz-SignedHeaders=host' +
        '&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404',
    );
  });

  it('names a given header as signed, before the host', () => {
    const url = new URL(
      presignS3Url({ ...AWS_EXAMPLE, method: 'PUT', headers: { 'content-type': 'image/png' } }),
    );

    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe('content-type;host');
  });

  it.each<[string, Partial<PresignRequest>]>([
    ['another method', { method: 'PUT' }],
    ['a delete', { method: 'DELETE' }],
    ['another file', { url: new URL('https://examplebucket.s3.amazonaws.com/other.txt') }],
    ['another content type', { headers: { 'content-type': 'text/html' } }],
    ['a longer life', { expiresInSeconds: 86401 }],
  ])('gives %s another signature', (_, change) => {
    expect(signatureOf({ ...AWS_EXAMPLE, ...change })).not.toBe(signatureOf(AWS_EXAMPLE));
  });
});

describe('encodeRfc3986', () => {
  it('encodes what encodeURIComponent leaves alone', () => {
    expect(encodeRfc3986("a b!'()*~-_.")).toBe('a%20b%21%27%28%29%2A~-_.');
  });
});
