import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../test/intl';
import { ShareButton } from '../ShareButton';

const URL = 'https://shop.example.test/en/p/ajwa-dates';

const press = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button'));
  });
};

describe('ShareButton', () => {
  const share = vi.fn();
  const writeText = vi.fn();

  beforeEach(() => {
    share.mockReset().mockResolvedValue(undefined);
    writeText.mockReset().mockResolvedValue(undefined);
    renderWithIntl(<ShareButton title="Ajwa Dates" url={URL} />);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('opens the device’s own share sheet where there is one', async () => {
    vi.stubGlobal('navigator', { share, clipboard: { writeText } });
    await press();

    expect(share).toHaveBeenCalledWith({ title: 'Ajwa Dates', url: URL });
    expect(writeText).not.toHaveBeenCalled();
  });

  it('copies the address elsewhere, says so, then goes back to normal', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await press();

    expect(writeText).toHaveBeenCalledWith(URL);
    expect(screen.getByRole('button')).toHaveTextContent('Link copied');
    act(() => void vi.advanceTimersByTime(2500));
    expect(screen.getByRole('button')).toHaveTextContent('Share');
  });

  it('takes a closed share sheet for a change of mind, not a failure', async () => {
    share.mockRejectedValue(new DOMException('closed', 'AbortError'));
    vi.stubGlobal('navigator', { share });
    await press();

    expect(screen.getByRole('button')).toHaveTextContent('Share');
  });

  it('says so when it could not share', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await press();

    expect(screen.getByRole('button')).toHaveTextContent('Could not share');
  });
});
