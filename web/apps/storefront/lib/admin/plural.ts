/** A count's two English forms: "1 order", "2 orders". `{count}` is replaced in either. */
export interface CountForms {
  one: string;
  other: string;
}

/** "1 variant", "0 variants", "12 variants": English needs only the two forms. */
export const countLabel = (forms: CountForms, count: number): string =>
  (count === 1 ? forms.one : forms.other).replace('{count}', String(count));
