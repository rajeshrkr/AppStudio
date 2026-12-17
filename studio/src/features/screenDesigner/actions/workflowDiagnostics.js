import { edgesFor, layoutWorkflow } from '../model/workflowOps';

/** Static graph inspection only: never executes actions or calls data sources. */
export function inspectWorkflow(workflow, issuesByStep = {}) {
  if (!workflow) return { rows: [], counts: { errors: 0, disconnected: 0, broken: 0, missingStart: 0 } };
  const nodes = workflow.nodes || [];
  const ids = new Set(nodes.map((n) => n.id));
  const { unreachable = [] } = layoutWorkflow(workflow);
  const loose = new Set(unreachable);
  const rows = [];
  if (!workflow.start || !ids.has(workflow.start)) rows.push({ id: 'start', kind: 'missingStart', severity: 'danger', title: 'Start is not connected', detail: workflow.start ? `Start target ${workflow.start} does not exist` : 'Connect Start to the first step' });
  nodes.forEach((node, index) => {
    const label = `${index + 1}. ${node.action}`;
    if (issuesByStep[node.id]) rows.push({ id: node.id, kind: 'errors', severity: 'danger', title: label, detail: issuesByStep[node.id] });
    if (loose.has(node.id)) rows.push({ id: node.id, kind: 'disconnected', severity: 'warning', title: label, detail: 'Not reachable from Start' });
    edgesFor(node.action).forEach(({ key }) => {
      if (node[key] && !ids.has(node[key])) rows.push({ id: node.id, kind: 'broken', severity: 'danger', title: label, detail: `${key} points to missing step ${node[key]}` });
    });
  });
  const counts = { errors: 0, disconnected: 0, broken: 0, missingStart: 0 };
  rows.forEach((r) => { counts[r.kind] += 1; });
  return { rows, counts, total: nodes.length };
}
