import { gatewayOutput, jsonPath } from './runtime';
import { emptyGridEdits } from './gridState';
import { traceData } from './trace';

/**
 * Runs one data call of a screen and puts the answer on its components
 * (shared by every generated screen; each call in screens/<screen>.logic.js is a few lines).
 *
 *   store    the screen's store (createScreenStore)
 *   ctx      { params, ... }; ctx.lastResponse / ctx.lastError are set for the next action step
 *   options
 *     screen, name, source   for the debug trace: "[seats] → showSeats  MobileCodeSample_CQ_Show_Seats_sp ✓ 320 ms"
 *     call      (signal) => Promise of the reply (gatewayRequest / apiRequest)
 *     outputs   [[componentName, property, pick], ...]   pick: { resultSet, path } (procedure) or '$.path' (REST)
 *     resetGrids   names of editable grids whose change tracking starts again with the new rows
 *
 * Returns true when it worked; false when it failed (the message is shown on the first output component).
 */
export async function loadData(store, ctx, { screen, name, source, call, outputs = [], resetGrids = [] }) {
  const ids = outputs.map(([componentName]) => store.getState().idOf(componentName));
  const controller = new AbortController();
  const start = Date.now();
  store.getState().registerRequest(controller);
  store.getState().setLoading(ids, true);
  try {
    ctx.lastResponse = undefined;
    const data = await call(controller.signal);
    ctx.lastResponse = data;
    if (controller.signal.aborted) return false;
    const st = store.getState();
    outputs.forEach(([, property, pick], i) => st.setComponentProp(ids[i], property, typeof pick === 'string' ? jsonPath(data, pick) : gatewayOutput(data, pick)));
    resetGrids.forEach((gridName) => st.setProps(gridName, emptyGridEdits()));
    st.setLoading(ids, false);
    traceData(screen, name, source, true, start, rowsInfo(data));
    return true;
  } catch (error) {
    if (controller.signal.aborted) return false;
    ctx.lastError = { message: error.message };
    store.getState().setError(ids, error.message);
    traceData(screen, name, source, false, start, error.message);
    return false;
  } finally {
    store.getState().unregisterRequest(controller);
  }
}

/** "3 rows" / "MsgCode 0" for the trace (never the values themselves). */
function rowsInfo(data) {
  const rows = data?.resultSets?.[0]?.rows;
  if (!Array.isArray(rows)) return '';
  const code = rows[0] && 'MsgCode' in rows[0] ? `MsgCode ${rows[0].MsgCode}, ` : '';
  return `${code}${rows.length} row${rows.length === 1 ? '' : 's'}`;
}
