'use server';

import { UNREACHABLE_STATUS } from '../../auth/api';
import { type StaffActionState, staffErrorOf } from '../staffCall';
import { staffStockApi } from './api';
import { STOCK_FORM_ERRORS } from './copy';
import {
  parseAdjustmentForm,
  parseBatchCostForm,
  parseLowLevelForm,
  parseReceiptForm,
  parseWriteOffForm,
} from './forms';
import { send } from './send';

const STATUS_SERVER_ERROR = 500;

/**
 * The sentence for a refused movement of stock. Sent twice, it counts twice, so an answer that
 * never came, or a fault, must not read as "try again".
 */
const movementErrorOf = (status: number, message: string | null): string =>
  status === UNREACHABLE_STATUS || status >= STATUS_SERVER_ERROR
    ? STOCK_FORM_ERRORS.unconfirmed
    : staffErrorOf(status, message);

/** Sets how few units of one pack count as low at one hub. */
export async function setLowLevelAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  return send(parseLowLevelForm(form), (caller, { warehouseId, variantId, reorderLevel }) =>
    staffStockApi.setLowLevel(caller, warehouseId, variantId, reorderLevel),
  );
}

/** Sets or clears what one unit of a batch cost to buy. */
export async function setBatchCostAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  return send(parseBatchCostForm(form), (caller, { batchId, unitCostPoysha }) =>
    staffStockApi.setBatchCost(caller, batchId, unitCostPoysha),
  );
}

/** Books a delivery of one pack into one hub. */
export async function receiveStockAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  return send(parseReceiptForm(form), staffStockApi.receive, movementErrorOf);
}

/** Corrects a count, with the reason and a note. */
export async function adjustStockAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  return send(parseAdjustmentForm(form), staffStockApi.adjust, movementErrorOf);
}

/** Throws away a batch, or part of one. */
export async function writeOffBatchAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  return send(
    parseWriteOffForm(form),
    (caller, { batchId, ...input }) => staffStockApi.writeOff(caller, batchId, input),
    movementErrorOf,
  );
}
