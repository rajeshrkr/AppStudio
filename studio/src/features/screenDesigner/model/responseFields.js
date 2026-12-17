/**
 * Response fields offered by the step pickers (Check response, Show message, Navigate parameters...).
 *
 * The result columns of a stored procedure are only known after it has run, so the columns seen in
 * "Test SP / API" and in Preview are remembered per project and data source operation (browser storage,
 * a convenience only - the design never depends on it). MsgCode / MsgDesc are always offered as the
 * standard response pattern.
 */
const KEY = (projectId, operationId) => `rnlcs.spColumns.${projectId}.${operationId}`;
const memory = new Map();
const STANDARD = ['MsgCode', 'MsgDesc'];

export const rowPath = (column, resultSet = 0) => `$.resultSets[${resultSet}].rows[0].${column}`;

/** Remembers the columns of each result set returned by a stored procedure run. */
export function rememberResultColumns(projectId, operationId, resultSets) {
  if (!projectId || !operationId || !Array.isArray(resultSets)) return;
  const columns = resultSets.map((set) => (Array.isArray(set?.columns) && set.columns.length ? set.columns : Object.keys(set?.rows?.[0] || {})));
  if (!columns.some((c) => c.length)) return;
  memory.set(KEY(projectId, operationId), columns);
  try {
    window.localStorage.setItem(KEY(projectId, operationId), JSON.stringify(columns));
  } catch {
    /* storage unavailable: keep the in-memory copy */
  }
}

/** Columns per result set last seen for this operation, or null. */
export function knownResultColumns(projectId, operationId) {
  const key = KEY(projectId, operationId);
  if (memory.has(key)) return memory.get(key);
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        memory.set(key, parsed);
        return parsed;
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * Fields a step in `workflow` can read from the last response: the columns of the stored procedures
 * called in that action (first row of each result set), then the standard MsgCode / MsgDesc.
 * Returns [{ path, label, group }] without duplicates.
 */
export function responseFieldsFor(design, workflow, projectId) {
  const ids = new Set(
    (workflow?.nodes || []).filter((n) => ['CallDataSource', 'Refresh', 'CallAndCheck'].includes(n.action) && n.args?.dataSourceId).map((n) => n.args.dataSourceId),
  );
  const out = [];
  const seen = new Set();
  const add = (path, label, group) => {
    if (seen.has(path)) return;
    seen.add(path);
    out.push({ path, label, group });
  };
  (design.dataSources || [])
    .filter((d) => ids.has(d.id) && d.kind === 'gateway' && d.operationId)
    .forEach((d) => {
      const name = String(d.operationId).replace(/^\d+:/, '');
      (knownResultColumns(projectId, d.operationId) || []).forEach((columns, set) =>
        columns.forEach((col) => add(rowPath(col, set), set ? `${col} (result set ${set + 1})` : col, name)),
      );
    });
  STANDARD.forEach((col) => add(rowPath(col), col, 'Standard SP response'));
  return out;
}
