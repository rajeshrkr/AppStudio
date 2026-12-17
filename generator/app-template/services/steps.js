import { runAction } from './actions';
import { traceAction, traceStep } from './trace';

/**
 * Runs the steps of one action, one at a time, and writes each step to the debug trace.
 * The step itself is done by runAction() (services/actions.js), the same code as the Studio preview.
 *
 *   const step = startAction(ctx, 'seats', 'Hold seats');
 *   if ((await step(1, 'Validate', {})) === FAILED) return false;
 *
 * What a step returns:
 *   NEXT     the step worked, go on
 *   FAILED   the step failed (its message is in ctx.lastError.message)
 *   YES / NO the answer of a condition step
 */
export const NEXT = 'next';
export const FAILED = 'onError';
export const YES = 'nextTrue';
export const NO = 'nextFalse';

const LABELS = {
  SetVariable: 'Set variable',
  SetProperty: 'Set property',
  Validate: 'Validate',
  CallDataSource: 'Call data source',
  CallAndCheck: 'Call & check result',
  Navigate: 'Navigate',
  ShowMessage: 'Show message',
  Confirm: 'Confirm',
  Condition: 'Condition',
  ResponseCondition: 'Check response',
  StopWorkflow: 'Stop',
  Refresh: 'Refresh',
  CustomScript: 'Custom JavaScript',
  OpenModal: 'Open modal',
  CloseModal: 'Close modal',
  ResetForm: 'Reset form',
  ClearData: 'Clear data',
  ResetToDefault: 'Reset to default',
  SaveSession: 'Save session',
  ClearSession: 'Sign out',
  OpenLink: 'Open link',
  CallPlugin: 'Call plugin',
  StartTrip: 'Start trip',
  StopTrip: 'Stop trip',
  CheckLocation: 'Check location',
};

export function startAction(ctx, screen, actionName) {
  traceAction(screen, actionName);
  return async function step(number, action, args, script) {
    const start = Date.now();
    const result = await runAction(action, args, ctx, script);
    traceStep(screen, number, LABELS[action] || action, result, start, result === FAILED ? ctx.lastError?.message : undefined);
    return result;
  };
}
