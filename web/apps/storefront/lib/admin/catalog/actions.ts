'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';

import { PICTURE_COPY } from '../../media/copy';
import { isPictureType } from '../../media/frames';
import type { UploadTicketState } from '../pictureUpload';
import { staffCaller } from '../session';
import {
  STAFF_CALL_ERRORS,
  staffDone,
  staffError,
  staffErrorOf,
  type StaffActionState,
} from '../staffCall';
import { staffCatalogApi } from './api';
import { CATALOG_FORM_ERRORS } from './copy';
import { parseCategoryForm, parseProductForm, parseVariantForm } from './forms';
import { productPath } from './query';
import { ALT_TEXT_MAX_LENGTH, MAX_IMPORT_BYTES, PRICING_MODES, type PricingMode } from './rules';

const field = (form: FormData, name: string): string => String(form.get(name) ?? '').trim();

type Caller = NonNullable<Awaited<ReturnType<typeof staffCaller>>>;
type Result = { ok: true } | { ok: false; status: number; message: string | null };

/** The shared back half of every catalog write: who is calling, the call, the redraw. */
const write = async (call: (caller: Caller) => Promise<Result>): Promise<StaffActionState> => {
  const caller = await staffCaller();
  if (!caller) {
    return staffError(STAFF_CALL_ERRORS.signedOut);
  }
  const result = await call(caller);
  if (!result.ok) {
    return staffError(staffErrorOf(result.status, result.message));
  }
  refresh();
  return staffDone();
};

/** Creates a draft and opens it, so its first variant can be added straight away. */
export async function createProductAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const parsed = parseProductForm(form);
  if (!parsed.ok) {
    return staffError(parsed.message);
  }
  const caller = await staffCaller();
  if (!caller) {
    return staffError(STAFF_CALL_ERRORS.signedOut);
  }
  const result = await staffCatalogApi.createProduct(caller, parsed.input);
  if (!result.ok) {
    return staffError(staffErrorOf(result.status, result.message));
  }
  redirect(productPath(result.data.id));
}

export async function updateProductAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const id = field(form, 'productId');
  const parsed = parseProductForm(form);
  if (!id || !parsed.ok) {
    return staffError(parsed.ok ? CATALOG_FORM_ERRORS.invalid : parsed.message);
  }
  return write((caller) => staffCatalogApi.updateProduct(caller, id, parsed.input));
}

/** Publishes or unpublishes, as the pressed button says. */
export async function setPublishedAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const id = field(form, 'productId');
  const publish = field(form, 'publish') === 'true';
  if (!id) {
    return staffError(CATALOG_FORM_ERRORS.invalid);
  }
  return write((caller) =>
    publish ? staffCatalogApi.publish(caller, id) : staffCatalogApi.unpublish(caller, id),
  );
}

/** Adds a variant (no `variantId`) or saves one, priced in taka on the form and poysha on the wire. */
export async function saveVariantAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const productId = field(form, 'productId');
  const variantId = field(form, 'variantId');
  const pricingMode = field(form, 'productPricingMode') as PricingMode;
  if (!productId || !PRICING_MODES.includes(pricingMode)) {
    return staffError(CATALOG_FORM_ERRORS.invalid);
  }
  const parsed = parseVariantForm(form, pricingMode);
  if (!parsed.ok) {
    return staffError(parsed.message);
  }
  return write((caller) =>
    variantId
      ? staffCatalogApi.updateVariant(caller, variantId, parsed.input)
      : staffCatalogApi.createVariant(caller, productId, parsed.input),
  );
}

/** Adds a category (no `categoryId`) or saves one. */
export async function saveCategoryAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const categoryId = field(form, 'categoryId');
  const parsed = parseCategoryForm(form);
  if (!parsed.ok) {
    return staffError(parsed.message);
  }
  if (categoryId && parsed.input.parentId === categoryId) {
    return staffError(CATALOG_FORM_ERRORS.invalid);
  }
  return write((caller) =>
    categoryId
      ? staffCatalogApi.updateCategory(caller, categoryId, parsed.input)
      : staffCatalogApi.createCategory(caller, parsed.input),
  );
}

export async function deactivateCategoryAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const id = field(form, 'categoryId');
  if (!id) {
    return staffError(CATALOG_FORM_ERRORS.invalid);
  }
  return write((caller) => staffCatalogApi.deactivateCategory(caller, id));
}

/** One picture's description, saved; or the picture made the main one; or removed. */
export async function imageAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const id = field(form, 'imageId');
  const intent = field(form, 'intent');
  const altText = field(form, 'altText');
  if (!id || altText.length > ALT_TEXT_MAX_LENGTH) {
    return staffError(CATALOG_FORM_ERRORS.invalid);
  }
  if (intent === 'primary') {
    return write((caller) => staffCatalogApi.makePrimary(caller, id));
  }
  if (intent === 'delete') {
    return write((caller) => staffCatalogApi.deleteImage(caller, id));
  }
  return write((caller) => staffCatalogApi.updateImage(caller, id, altText || null));
}

/** The shared half of both upload requests: the checks, who is calling, and the answer's shape. */
const requestTicket = async (
  ownerId: string,
  fileName: string,
  contentType: string,
  call: (caller: Caller) => ReturnType<typeof staffCatalogApi.uploadUrl>,
): Promise<UploadTicketState> => {
  if (!ownerId || !fileName || !isPictureType(contentType)) {
    return { status: 'error', message: PICTURE_COPY.wrongType };
  }
  const caller = await staffCaller();
  if (!caller) {
    return { status: 'error', message: STAFF_CALL_ERRORS.signedOut };
  }
  const result = await call(caller);
  if (!result.ok) {
    return { status: 'error', message: staffErrorOf(result.status, result.message) };
  }
  return { status: 'ready', signedUrl: result.data.signedUrl, objectPath: result.data.objectPath };
};

/**
 * Asks the API where to put a picture. The browser then sends the file straight to storage, and
 * `registerImageAction` records it: the file never passes through this server.
 */
export async function requestUploadAction(
  productId: string,
  fileName: string,
  contentType: string,
): Promise<UploadTicketState> {
  return requestTicket(productId, fileName, contentType, (caller) =>
    staffCatalogApi.uploadUrl(caller, productId, fileName, contentType),
  );
}

/** The same for a category's picture, which `setCategoryImageAction` then records. */
export async function requestCategoryUploadAction(
  categoryId: string,
  fileName: string,
  contentType: string,
): Promise<UploadTicketState> {
  return requestTicket(categoryId, fileName, contentType, (caller) =>
    staffCatalogApi.categoryUploadUrl(caller, categoryId, fileName, contentType),
  );
}

/** Shows an uploaded picture as the category's; the API deletes the one before it. */
export async function setCategoryImageAction(
  categoryId: string,
  objectPath: string,
): Promise<StaffActionState> {
  if (!categoryId || !objectPath) {
    return staffError(CATALOG_FORM_ERRORS.invalid);
  }
  return write((caller) => staffCatalogApi.setCategoryImage(caller, categoryId, objectPath));
}

export async function removeCategoryImageAction(categoryId: string): Promise<StaffActionState> {
  if (!categoryId) {
    return staffError(CATALOG_FORM_ERRORS.invalid);
  }
  return write((caller) => staffCatalogApi.removeCategoryImage(caller, categoryId));
}

/** Records an uploaded picture; the first one becomes the main picture. */
export async function registerImageAction(
  productId: string,
  objectPath: string,
  altText: string,
  makePrimary: boolean,
): Promise<StaffActionState> {
  if (!productId || !objectPath || altText.length > ALT_TEXT_MAX_LENGTH) {
    return staffError(CATALOG_FORM_ERRORS.invalid);
  }
  return write((caller) =>
    staffCatalogApi.addImage(caller, productId, objectPath, altText.trim() || null, makePrimary),
  );
}

export type ImportState =
  | { status: 'idle' }
  | {
      status: 'report';
      dryRun: boolean;
      applied: boolean;
      totalRows: number;
      productsCreated: number;
      variantsCreated: number;
      issues: { line: number; column: string | null; message: string }[];
      csv: string;
      at: number;
    }
  | { status: 'error'; message: string; at: number };

/** Checks a CSV (`dryRun`) or imports it. The report is the answer either way. */
export async function importAction(_prev: ImportState, form: FormData): Promise<ImportState> {
  const csv = String(form.get('csv') ?? '');
  const dryRun = field(form, 'mode') !== 'apply';
  if (!csv.trim()) {
    return { status: 'error', message: CATALOG_FORM_ERRORS.csvMissing, at: Date.now() };
  }
  if (new TextEncoder().encode(csv).length > MAX_IMPORT_BYTES) {
    return { status: 'error', message: CATALOG_FORM_ERRORS.csvLarge, at: Date.now() };
  }
  const caller = await staffCaller();
  if (!caller) {
    return { status: 'error', message: STAFF_CALL_ERRORS.signedOut, at: Date.now() };
  }
  const result = await staffCatalogApi.importProducts(caller, csv, dryRun);
  if (!result.ok) {
    return {
      status: 'error',
      message: staffErrorOf(result.status, result.message),
      at: Date.now(),
    };
  }
  if (result.data.applied) {
    refresh();
  }
  return { status: 'report', ...result.data, csv, at: Date.now() };
}
