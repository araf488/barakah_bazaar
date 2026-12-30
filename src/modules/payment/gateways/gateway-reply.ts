import { GatewayRefundResult, GatewayResult } from '../ports/payment-gateway.port';

/** A JSON object a provider sent. Every field is untrusted until it is read as a known type. */
export type GatewayBody = Record<string, unknown>;

/** What a provider answered. `body` is null when the answer was not a JSON object. */
export interface GatewayReply {
  readonly httpStatus: number;
  readonly body: GatewayBody | null;
}

export const isRecord = (value: unknown): value is GatewayBody =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A non-empty string field, or null. Anything else (number, object, blank) is treated as absent. */
export const textOf = (body: GatewayBody, field: string): string | null => {
  const value = body[field];
  return typeof value === 'string' && value.trim() !== '' ? value : null;
};

/** Puts `value` into a one-placeholder failure template. */
export const fill = (template: string, value: string): string =>
  template.replace('{0}', () => value);

/** A response body as a JSON object, or null. An error page is often not JSON at all. */
export const readJsonObject = async (response: Response): Promise<GatewayBody | null> => {
  try {
    const parsed: unknown = await response.json();
    return isRecord(parsed) ? parsed : null;
  } catch {
    // The HTTP status carries the decision when the body cannot be read.
    return null;
  }
};

/** An error's name and nothing else: a fetch error message can echo the request URL or body. */
export const errorNameOf = (error: unknown): string =>
  isRecord(error) && typeof error.name === 'string' ? error.name : typeof error;

/** A charge the provider did not take. */
export const chargeFailure = (failureReason: string): GatewayResult => ({
  ok: false,
  reference: null,
  pending: false,
  failureReason,
});

/** A refund refusal. `ambiguous` when the provider may have acted on a request whose answer was lost. */
export const refundFailure = (failureReason: string, ambiguous: boolean): GatewayRefundResult => ({
  ...chargeFailure(failureReason),
  ambiguous,
});
