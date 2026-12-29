// Reading a list's filters from its address, and writing them back.

export type Params = Record<string, string | string[] | undefined>;

export const first = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value)?.trim() ?? '';

export const pageOf = (params: Params | undefined): number => {
  const page = Number.parseInt(first(params?.page), 10);
  return Number.isInteger(page) && page > 1 ? page : 1;
};

/** An address with only what differs from the default: page 1 and empty filters are left out. */
export const hrefOf = (
  path: string,
  page: number,
  filters: Record<string, string | undefined>,
): string => {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) {
    if (value) {
      params.set(name, value);
    }
  }
  if (page > 1) {
    params.set('page', String(page));
  }
  const text = params.toString();
  return text ? `${path}?${text}` : path;
};
