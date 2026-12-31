import { act, fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';

import { TextField } from '../fields';

function Form() {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  return (
    <>
      <TextField label="Name" name="name" value={name} onValueChange={setName} />
      <TextField label="Phone" name="phone" value={phone} onValueChange={setPhone} />
      <output>{name}</output>
    </>
  );
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('TextField', () => {
  it('keeps what was typed before the page woke up', async () => {
    const container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = renderToString(<Form />);
    screen.getByLabelText<HTMLInputElement>('Name').value = 'Karim Uddin';

    await act(async () => {
      hydrateRoot(container, <Form />);
    });
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '01712345678' } });

    expect(screen.getByLabelText('Name')).toHaveValue('Karim Uddin');
    expect(screen.getByRole('status')).toHaveTextContent('Karim Uddin');
  });

  it('leaves a value it already knows alone', () => {
    const heard: string[] = [];
    const container = document.body.appendChild(document.createElement('div'));
    act(() => {
      hydrateRoot(
        Object.assign(container, {
          innerHTML: renderToString(
            <TextField label="Name" value="Karim" onValueChange={() => undefined} />,
          ),
        }),
        <TextField label="Name" value="Karim" onValueChange={(value) => heard.push(value)} />,
      );
    });
    expect(heard).toEqual([]);
  });
});
