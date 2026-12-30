import type { StaffActionState } from '../../lib/admin/staffCall';

/**
 * A staff action's answer: the refusal as an alert, the success as a status line. Both are
 * live regions, so a screen reader hears them without moving focus.
 */
export function StaffNotice({ state, done }: { state: StaffActionState; done: string }) {
  if (state.status === 'error') {
    return (
      <p
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
      >
        {state.message}
      </p>
    );
  }
  if (state.status === 'done') {
    return (
      <p
        role="status"
        className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-800"
      >
        {state.message ?? done}
      </p>
    );
  }
  return null;
}
