import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ReviewStatusPill } from '../ReviewStatusPill';

describe('ReviewStatusPill', () => {
  it.each([
    ['PENDING', 'Waiting'],
    ['PUBLISHED', 'Published'],
    ['REJECTED', 'Rejected'],
  ] as const)('says %s in words', (status, label) => {
    render(<ReviewStatusPill status={status} />);

    expect(screen.getByText(label)).toBeInTheDocument();
  });
});
