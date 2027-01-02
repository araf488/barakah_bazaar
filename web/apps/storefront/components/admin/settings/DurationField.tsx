import { useId } from 'react';

import { type DurationUnit, splitMinutes } from '../../../lib/admin/durations';
import { fill } from '../../../lib/admin/plural';
import { LIFETIMES_COPY, UNIT_LABELS } from '../../../lib/admin/settings/copy';
import { unitField } from '../../../lib/admin/settings/rules';
import { FIELD, FIELD_LABEL } from '../../fieldLayout';
import { CONTROL } from '../fields';

/** A length of time as a number and its unit, in the largest unit that gives a whole number. */
export function DurationField({
  label,
  name,
  minutes,
  units,
  hint,
}: {
  label: string;
  name: string;
  minutes: number;
  units: readonly DurationUnit[];
  hint?: string | undefined;
}) {
  const id = useId();
  const { amount, unit } = splitMinutes(minutes, units);
  return (
    <div className={FIELD}>
      <label htmlFor={id} className={FIELD_LABEL}>
        {label}
      </label>
      <div className="min-w-0">
        <div className="flex gap-2">
          <input
            id={id}
            type="text"
            name={name}
            defaultValue={amount}
            inputMode="numeric"
            autoComplete="off"
            required
            aria-describedby={hint ? `${id}-hint` : undefined}
            className={`${CONTROL} min-h-11 min-w-0 flex-1 px-4`}
          />
          <select
            name={unitField(name)}
            defaultValue={unit}
            aria-label={fill(LIFETIMES_COPY.unitOf, { label })}
            className={`${CONTROL} min-h-11 max-w-32 px-3`}
          >
            {units.map((known) => (
              <option key={known} value={known}>
                {UNIT_LABELS[known]}
              </option>
            ))}
          </select>
        </div>
        {hint ? (
          <p id={`${id}-hint`} className="mt-1 text-xs text-subtle">
            {hint}
          </p>
        ) : null}
      </div>
    </div>
  );
}
