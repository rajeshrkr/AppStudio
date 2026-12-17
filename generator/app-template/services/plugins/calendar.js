/**
 * Calendar plugin (expo-calendar): the phone's own "add event" screen; the user confirms. No calendar permission.
 */
import { createEventInCalendarAsync } from 'expo-calendar/legacy';
import { parseDateTime } from './dateValue';

export async function addEvent(inputs = {}) {
  const title = String(inputs.title ?? '').trim();
  if (!title) throw new Error('The event has no title.');
  const start = parseDateTime(inputs.start);
  if (!start) throw new Error('The event has no valid start date and time.');
  const minutes = Math.max(5, Math.min(1440, Number(inputs.durationMinutes) || 60));
  const result = await createEventInCalendarAsync({
    title,
    startDate: start,
    endDate: new Date(start.getTime() + minutes * 60000),
    ...(inputs.location ? { location: String(inputs.location) } : {}),
    ...(inputs.notes ? { notes: String(inputs.notes) } : {}),
  });
  return result && result.action === 'canceled' ? null : { ok: true };
}
