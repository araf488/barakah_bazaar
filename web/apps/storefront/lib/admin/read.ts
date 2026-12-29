import { callApi } from '../auth/api';
import type { Loaded } from './orders/api';
import { staffCaller } from './session';

const STATUS_UNAUTHORIZED = 401;

/** One staff read, as the staff member signed in. Not ok without a session, or when refused. */
export const readAsStaff = async <T>(path: string): Promise<Loaded<T>> => {
  const caller = await staffCaller();
  return caller ? callApi<T>('GET', path, caller) : { ok: false, status: STATUS_UNAUTHORIZED };
};
