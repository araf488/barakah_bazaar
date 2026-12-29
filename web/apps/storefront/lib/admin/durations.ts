// Lengths of time staff set in minutes, hours or days, and the API keeps in minutes.

const MINUTES_IN = { days: 1440, hours: 60, minutes: 1 } as const;

export type DurationUnit = keyof typeof MINUTES_IN;

export const isDurationUnit = (value: string): value is DurationUnit => value in MINUTES_IN;

export const minutesIn = (amount: number, unit: DurationUnit): number => amount * MINUTES_IN[unit];

export interface Duration {
  amount: number;
  unit: DurationUnit;
}

/** The largest of the units that divides it evenly: 43200 is 30 days, 90 is 90 minutes. */
export const splitMinutes = (
  minutes: number,
  units: readonly DurationUnit[] = ['days', 'hours', 'minutes'],
): Duration => {
  const unit = units.find((known) => minutes % MINUTES_IN[known] === 0) ?? 'minutes';
  return { amount: minutes / MINUTES_IN[unit], unit };
};

/** "30 days", "1 hour", "90 minutes". */
export const durationText = (minutes: number): string => {
  // None at all reads as minutes: "0 days" sounds like a day was meant.
  const { amount, unit } =
    minutes === 0 ? ({ amount: 0, unit: 'minutes' } as const) : splitMinutes(minutes);
  return `${amount} ${amount === 1 ? unit.slice(0, -1) : unit}`;
};
