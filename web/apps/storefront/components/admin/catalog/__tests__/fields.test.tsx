import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AdminCheckbox, AdminInput, AdminSelect, AdminSubmit, AdminTextArea } from '../../fields';
import { StaffNotice } from '../../StaffNotice';

describe('AdminInput', () => {
  it('labels the field, describes it with its hint and reports typed values', () => {
    const onChange = vi.fn();
    render(
      <AdminInput
        label="SKU"
        name="sku"
        hint="Unique code"
        defaultValue="A-1"
        onChange={onChange}
      />,
    );

    const input = screen.getByLabelText('SKU');
    expect(input).toHaveAttribute('name', 'sku');
    expect(input).toHaveValue('A-1');
    expect(input).toHaveAccessibleDescription('Unique code');
    fireEvent.change(input, { target: { value: 'B-2' } });
    expect(onChange).toHaveBeenCalledWith('B-2');
  });

  it('has no description without a hint', () => {
    render(<AdminInput label="SKU" name="sku" />);

    expect(screen.getByLabelText('SKU')).not.toHaveAttribute('aria-describedby');
  });

  it('is a text field unless told otherwise', () => {
    render(<AdminInput label="SKU" name="sku" />);

    expect(screen.getByLabelText('SKU')).toHaveAttribute('type', 'text');
  });

  it('can be a datetime-local field that reports the typed value', () => {
    const onChange = vi.fn();
    render(
      <AdminInput
        type="datetime-local"
        label="Starts"
        name="startsAt"
        defaultValue="2026-12-20T09:00"
        onChange={onChange}
      />,
    );

    const input = screen.getByLabelText('Starts');
    expect(input).toHaveAttribute('type', 'datetime-local');
    expect(input).toHaveValue('2026-12-20T09:00');
    fireEvent.change(input, { target: { value: '2026-12-21T10:30' } });
    expect(onChange).toHaveBeenCalledWith('2026-12-21T10:30');
  });
});

describe('AdminTextArea', () => {
  it('is a labelled textarea with a default value', () => {
    render(<AdminTextArea label="Notes" name="notes" defaultValue="Hello" />);

    expect(screen.getByLabelText('Notes')).toHaveValue('Hello');
    expect(screen.getByLabelText('Notes').tagName).toBe('TEXTAREA');
  });
});

describe('AdminSelect', () => {
  it('starts on the placeholder and lists the options', () => {
    render(
      <AdminSelect
        label="Category"
        name="categoryId"
        placeholder="Choose"
        options={[
          { value: 'a', label: 'Dates' },
          { value: 'b', label: 'Honey' },
        ]}
      />,
    );

    const select = screen.getByLabelText('Category');
    expect(select).toHaveValue('');
    expect(Array.from(select.querySelectorAll('option')).map((o) => o.textContent)).toEqual([
      'Choose',
      'Dates',
      'Honey',
    ]);
  });

  it('keeps grouped options under their heading, next to those with none', () => {
    render(
      <AdminSelect
        label="What"
        name="what"
        defaultValue="product.updated"
        options={[
          { value: 'all', label: 'All' },
          { label: 'Products', options: [{ value: 'product.updated', label: 'Edited a product' }] },
        ]}
      />,
    );

    expect(screen.getByLabelText('What')).toHaveValue('product.updated');
    expect(screen.getByRole('group', { name: 'Products' })).toHaveTextContent('Edited a product');
    expect(screen.getByRole('option', { name: 'All' }).parentElement?.tagName).toBe('SELECT');
  });

  it('starts on the default value', () => {
    render(
      <AdminSelect
        label="Category"
        name="c"
        defaultValue="b"
        options={[{ value: 'b', label: 'B' }]}
      />,
    );

    expect(screen.getByLabelText('Category')).toHaveValue('b');
  });

  it('reports the chosen value', () => {
    const onChange = vi.fn();
    render(
      <AdminSelect
        label="Type"
        name="type"
        defaultValue="a"
        onChange={onChange}
        options={[
          { value: 'a', label: 'A' },
          { value: 'b', label: 'B' },
        ]}
      />,
    );

    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'b' } });

    expect(onChange).toHaveBeenCalledWith('b');
    expect(screen.getByLabelText('Type')).toHaveValue('b');
  });

  it('changes without an onChange', () => {
    render(
      <AdminSelect
        label="Type"
        name="type"
        defaultValue="a"
        options={[
          { value: 'a', label: 'A' },
          { value: 'b', label: 'B' },
        ]}
      />,
    );

    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'b' } });

    expect(screen.getByLabelText('Type')).toHaveValue('b');
  });
});

describe('AdminCheckbox', () => {
  it('reports the checked state', () => {
    const onChange = vi.fn();
    render(<AdminCheckbox label="Perishable" name="isPerishable" onChange={onChange} />);

    fireEvent.click(screen.getByLabelText('Perishable'));
    expect(onChange).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByLabelText('Perishable'));
    expect(onChange).toHaveBeenLastCalledWith(false);
  });
});

describe('AdminSubmit', () => {
  it('shows its label, and the progress label while busy', () => {
    const { rerender } = render(<AdminSubmit label="Save" pending="Saving…" busy={false} />);
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();

    rerender(<AdminSubmit label="Save" pending="Saving…" busy />);
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  });
});

describe('StaffNotice', () => {
  it('shows nothing while idle', () => {
    const { container } = render(<StaffNotice state={{ status: 'idle' }} done="Saved." />);

    expect(container).toBeEmptyDOMElement();
  });

  it('shows a refusal as an alert', () => {
    render(<StaffNotice state={{ status: 'error', message: 'Nope.', at: 1 }} done="Saved." />);

    expect(screen.getByRole('alert')).toHaveTextContent('Nope.');
  });

  it('shows success as a status, with the caller’s words', () => {
    render(<StaffNotice state={{ status: 'done', at: 1 }} done="Saved." />);

    expect(screen.getByRole('status')).toHaveTextContent('Saved.');
  });
});
