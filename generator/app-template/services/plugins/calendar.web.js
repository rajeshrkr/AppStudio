/** Calendar in the Studio (Preview): checks the event and returns; the phone shows its "add event" screen. */
import { parseDateTime } from './dateValue';

export async function addEvent(inputs = {}) {
  if (!String(inputs.title ?? '').trim()) throw new Error('The event has no title.');
  if (!parseDateTime(inputs.start)) throw new Error('The event has no valid start date and time.');
  return { ok: true, simulated: true };
}
