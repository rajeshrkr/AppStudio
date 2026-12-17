import { useMemo } from 'react';
import { Background, Controls, MarkerType, ReactFlow } from '@xyflow/react';
import '@xyflow/react/dist/style.css';

/** Read-only, preview-only graph. Never mutates workflow definitions. */
export default function WorkflowTraceCanvas({ workflow, current, paused, breakpoints, onToggleBreakpoint, onSelect, selectedId, completed = {} }) {
  const { nodes, edges } = useMemo(() => {
    const steps = workflow?.nodes || [];
    const ids = new Set(steps.map(s => String(s.id)));
    const nodes = steps.map((step, index) => {
      const id = String(step.id);
      const key = `${workflow.id}:${id}`;
      const active = current?.nodeId === step.id;
      const isPaused = active && Boolean(paused);
      const done = completed[key];
      return {
        id, position: { x: (index % 3) * 260, y: Math.floor(index / 3) * 155 },
        data: { label: <div style={{ minWidth: 170, textAlign: 'left', fontSize: 12 }}>
          <div className="d-flex align-items-center gap-2 mb-1"><strong className="text-truncate">{step.action}</strong><span className="ms-auto">{isPaused ? '⏸' : done ? '✓' : ''}</span></div>
          <div className="text-muted text-truncate">{id}</div>
          <button type="button" className={`btn btn-sm mt-1 ${breakpoints[key] ? 'btn-danger' : 'btn-outline-secondary'}`} onClick={e => { e.stopPropagation(); onToggleBreakpoint(key); }} title="Toggle breakpoint" aria-label={`Toggle breakpoint for ${id}`}>● {breakpoints[key] ? 'Breakpoint' : 'Breakpoint'}</button>
        </div> },
        style: { border: isPaused ? '3px solid #d97706' : active ? '3px solid #2563eb' : done ? '2px solid #16a34a' : '1px solid #94a3b8', borderRadius: 9, background: isPaused ? '#fffbeb' : '#fff', padding: 9 },
      };
    });
    const edges = steps.flatMap(step => ['next', 'nextTrue', 'nextFalse', 'onError'].filter(k => step[k] && ids.has(String(step[k]))).map(k => ({ id: `${step.id}-${k}-${step[k]}`, source: String(step.id), target: String(step[k]), label: k === 'next' ? '' : k, type: 'smoothstep', markerEnd: { type: MarkerType.ArrowClosed }, style: { stroke: k === 'onError' ? '#dc2626' : k === 'nextTrue' ? '#16a34a' : '#64748b' } })));
    return { nodes, edges };
  }, [workflow, current, paused, breakpoints, onToggleBreakpoint, completed]);
  if (!workflow) return <div className="text-muted small p-2">Click an event in Developer Preview to display its workflow.</div>;
  return <div style={{ height: 360, border: '1px solid #dce2e9', borderRadius: 8 }} aria-label="Workflow execution flowchart">
    <ReactFlow key={workflow.id} nodes={nodes} edges={edges} fitView fitViewOptions={{ padding: .3 }} nodesDraggable={false} nodesConnectable={false} elementsSelectable onNodeClick={(_, node) => onSelect(node.id)} proOptions={{ hideAttribution: true }}>
      <Background gap={20} size={1} /><Controls showInteractive={false} />
    </ReactFlow>
  </div>;
}
