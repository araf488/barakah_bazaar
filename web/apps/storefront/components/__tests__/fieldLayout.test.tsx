import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../test/intl';
import { PlaceSelect } from '../account/PlacePicker';
import { AdminInput, AdminSelect, AdminTextArea } from '../admin/fields';
import { DurationField } from '../admin/settings/DurationField';

/** The field around a control: the label in its first row, all the rest in its second. */
const fieldOf = (label: string) => screen.getByText(label, { selector: 'label' }).parentElement!;

const expectTwoSharedRows = (label: string) => {
  const field = fieldOf(label);
  expect(field).toHaveClass('grid', 'grid-rows-subgrid', 'row-span-2');
  expect(field.children).toHaveLength(2);
  expect(field.firstElementChild).toHaveClass('self-end');
  expect(field.lastElementChild).toContainElement(screen.getByLabelText(label));
};

describe('fields side by side', () => {
  it('keeps an input and its hint together under the label', () => {
    renderWithIntl(
      <AdminInput label="Price" name="price" hint="In taka" className="sm:col-span-2" />,
    );

    expectTwoSharedRows('Price');
    expect(fieldOf('Price')).toHaveClass('sm:col-span-2');
    expect(fieldOf('Price').lastElementChild).toContainElement(screen.getByText('In taka'));
  });

  it('lays out a select, a text area, a length of time and a place the same way', () => {
    renderWithIntl(
      <>
        <AdminSelect label="Storage" name="storage" options={[{ value: 'a', label: 'A' }]} />
        <AdminTextArea label="Note" name="note" />
        <DurationField label="Signed out after" name="idle" minutes={60} units={['hours']} />
        <PlaceSelect
          label="District"
          value="Dhaka"
          onChange={vi.fn()}
          places={{ status: 'loading', items: [], retry: vi.fn() }}
          disabled={false}
        />
      </>,
    );

    for (const label of ['Storage', 'Note', 'Signed out after', 'District']) {
      expectTwoSharedRows(label);
    }
  });

  it('starts the text of a select level with typed text, whose own 4px it allows for', () => {
    renderWithIntl(
      <>
        <AdminInput label="Brand" name="brand" />
        <AdminSelect label="Storage" name="storage" options={[{ value: 'a', label: 'A' }]} />
      </>,
    );

    expect(screen.getByLabelText('Brand')).toHaveClass('px-4');
    expect(screen.getByLabelText('Storage')).toHaveClass('px-3');
    expect(screen.getByLabelText('Storage')).not.toHaveClass('px-4');
  });
});
