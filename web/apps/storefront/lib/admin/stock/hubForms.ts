import { MAX_ADDRESS_LINE_LENGTH, POST_CODE_PATTERN } from '../../account/rules';
import { STORAGE_TYPES } from '../catalog/rules';
import type { HubInput } from './api';
import { STOCK_FORM_ERRORS } from './copy';
import { type Parsed, refuse, text, WHOLE } from './forms';
import { HUB_FORM_ERRORS } from './hubCopy';
import {
  HUB_CODE_MAX_LENGTH,
  HUB_CODE_PATTERN,
  HUB_NAME_MAX_LENGTH,
  MAX_HUB_RADIUS_KM,
  parseMapPoint,
} from './rules';

// Reading the hub forms, making the API's checks first where the form can.

const isFilled = (value: string, max: number): boolean => value !== '' && value.length <= max;

const isRadius = (value: string): boolean =>
  WHOLE.test(value) && Number(value) >= 1 && Number(value) <= MAX_HUB_RADIUS_KM;

const readHub = (form: FormData) => {
  const map = text(form, 'map');
  const kept = form.getAll('storage');
  return {
    code: text(form, 'code').toUpperCase(),
    nameEn: text(form, 'nameEn'),
    nameBn: text(form, 'nameBn'),
    division: text(form, 'division'),
    district: text(form, 'district'),
    unit: text(form, 'unit'),
    area: text(form, 'area'),
    addressLine: text(form, 'addressLine'),
    postCode: text(form, 'postCode'),
    storageTypes: STORAGE_TYPES.filter((type) => kept.includes(type)),
    map,
    point: parseMapPoint(map),
    radius: text(form, 'radius'),
  };
};
type HubFields = ReturnType<typeof readHub>;

/** Each check with what it says when it fails, in the order the fields appear. */
const CHECKS: readonly (readonly [(hub: HubFields) => boolean, string])[] = [
  [
    ({ code }) => isFilled(code, HUB_CODE_MAX_LENGTH) && HUB_CODE_PATTERN.test(code),
    HUB_FORM_ERRORS.code,
  ],
  [({ nameEn }) => isFilled(nameEn, HUB_NAME_MAX_LENGTH), HUB_FORM_ERRORS.name],
  [({ nameBn }) => nameBn.length <= HUB_NAME_MAX_LENGTH, HUB_FORM_ERRORS.nameBnTooLong],
  [
    ({ division, district, unit }) => [division, district, unit].every(Boolean),
    HUB_FORM_ERRORS.place,
  ],
  [
    ({ addressLine }) => isFilled(addressLine, MAX_ADDRESS_LINE_LENGTH),
    HUB_FORM_ERRORS.addressLine,
  ],
  [({ postCode }) => !postCode || POST_CODE_PATTERN.test(postCode), HUB_FORM_ERRORS.postCode],
  [({ storageTypes }) => storageTypes.length > 0, HUB_FORM_ERRORS.storage],
  [({ map, point }) => !map || point !== null, HUB_FORM_ERRORS.map],
  [({ radius }) => !radius || isRadius(radius), HUB_FORM_ERRORS.radius],
];

/** A hub's details. What was left empty goes as null, which clears it on an edit. */
export const parseHubForm = (form: FormData): Parsed<HubInput> => {
  const hub = readHub(form);
  const failed = CHECKS.find(([isFine]) => !isFine(hub));
  if (failed) {
    return refuse(failed[1]);
  }
  return {
    ok: true,
    input: {
      code: hub.code,
      nameEn: hub.nameEn,
      nameBn: hub.nameBn || null,
      division: hub.division,
      district: hub.district,
      unit: hub.unit,
      area: hub.area || null,
      addressLine: hub.addressLine,
      postCode: hub.postCode || null,
      latitude: hub.point?.latitude ?? null,
      longitude: hub.point?.longitude ?? null,
      serviceRadiusKm: hub.radius ? Number(hub.radius) : null,
      storageTypes: hub.storageTypes,
    },
  };
};

export const parseHubEditForm = (form: FormData): Parsed<{ hubId: string; hub: HubInput }> => {
  const hubId = text(form, 'hubId');
  const parsed = parseHubForm(form);
  if (!parsed.ok) {
    return parsed;
  }
  return hubId
    ? { ok: true, input: { hubId, hub: parsed.input } }
    : refuse(STOCK_FORM_ERRORS.invalid);
};

/** Which hub to close, or to open again. */
export const parseHubStatusForm = (form: FormData): Parsed<{ hubId: string; open: boolean }> => {
  const hubId = text(form, 'hubId');
  const open = text(form, 'open');
  return hubId && ['true', 'false'].includes(open)
    ? { ok: true, input: { hubId, open: open === 'true' } }
    : refuse(STOCK_FORM_ERRORS.invalid);
};
