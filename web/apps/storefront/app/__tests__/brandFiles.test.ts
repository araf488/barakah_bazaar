// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { brandShareImage } from '../../lib/seo/social';
import manifest from '../manifest';

const PUBLIC = join(import.meta.dirname, '../../public');

/** Width and height from a PNG's header. */
const pngSize = (path: string): string => {
  const file = readFileSync(join(PUBLIC, path));
  return `${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`;
};

describe('brand files', () => {
  it('ships every icon the manifest names, at the size it says', () => {
    const icons = manifest().icons ?? [];
    expect(icons).toHaveLength(3);
    expect(icons.map((icon) => pngSize(icon.src))).toEqual(icons.map((icon) => icon.sizes));
  });

  it.each(['bn', 'en'] as const)('ships the %s share picture', (locale) => {
    expect(existsSync(join(PUBLIC, brandShareImage(locale, '').url))).toBe(true);
  });
});
