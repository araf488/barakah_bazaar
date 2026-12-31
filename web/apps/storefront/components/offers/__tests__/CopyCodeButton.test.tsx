import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../test/intl';
import { CopyCodeButton } from '../CopyCodeButton';

const press = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button'));
  });
};

describe('CopyCodeButton', () => {
  const writeText = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    writeText.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    renderWithIntl(<CopyCodeButton code="EID25" />);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('copies the code, says so, then offers to copy again', async () => {
    await press();

    expect(writeText).toHaveBeenCalledWith('EID25');
    expect(screen.getByRole('button', { name: 'Copied code EID25' })).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(2500));
    expect(screen.getByRole('button', { name: 'Copy code EID25' })).toBeInTheDocument();
  });

  it('says so when the browser refuses', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    await press();

    expect(screen.getByRole('button')).toHaveTextContent('Could not copy');
  });
});
