/**
 * A labelled field in two parts, the label and then the control with whatever belongs under it.
 * Fields side by side in a grid share the same two rows, so their controls line up even when one
 * label takes two lines and the next takes one. Outside a grid the parts simply stack.
 */
export const FIELD = 'row-span-2 grid min-w-0 grid-cols-1 grid-rows-subgrid gap-y-1.5';

/** The label sits right above its own control when a longer one beside it makes the row taller. */
export const FIELD_LABEL = 'block self-end text-sm font-semibold text-ink';
