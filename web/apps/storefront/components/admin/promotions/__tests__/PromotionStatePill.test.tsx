import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PromotionStatePill } from '../PromotionStatePill';

describe('PromotionStatePill', () => {
  it.each([
    ['RUNNING', 'Running'],
    ['SCHEDULED', 'Scheduled'],
    ['ENDED', 'Ended'],
    ['OFF', 'Switched off'],
  ] as const)('says %s in words', (state, label) => {
    render(<PromotionStatePill state={state} />);

    expect(screen.getByText(label)).toBeInTheDocument();
  });
});
