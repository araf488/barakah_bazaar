import { fill } from '../../lib/admin/plural';
import type { ConfirmStep } from './ConfirmAction';

/** An action's words with the name of what it acts on in them. */
export const named = <T extends { confirm: ConfirmStep; done: string }>(
  copy: T,
  name: string,
): T => ({
  ...copy,
  confirm: { ...copy.confirm, question: fill(copy.confirm.question, { name }) },
  done: fill(copy.done, { name }),
});
