import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { JsonLd } from '../JsonLd';

const block = (data: Record<string, unknown>): HTMLScriptElement | null =>
  render(<JsonLd data={data} />).container.querySelector('script');

describe('JsonLd', () => {
  it('writes the facts as data, not as a script that runs', () => {
    const script = block({ name: 'আজওয়া খেজুর' });
    expect(script?.type).toBe('application/ld+json');
    expect(JSON.parse(script?.textContent ?? '')).toEqual({ name: 'আজওয়া খেজুর' });
  });

  it('cannot be ended early by a product description', () => {
    const description = '</script><script>alert(1)</script>';
    const script = block({ description });
    expect(script?.textContent).not.toContain('<');
    expect(JSON.parse(script?.textContent ?? '')).toEqual({ description });
  });
});
