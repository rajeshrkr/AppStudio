import { memo, useEffect, useMemo, useState } from 'react';
import { Background, Controls, Handle, MarkerType, MiniMap, Position, ReactFlow, ReactFlowProvider, useReactFlow } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { edgesFor, layoutWorkflow, stepSummary, stepType } from '../model/workflowOps';
import { stepTone } from './stepStyle';

const NODE_WIDTH = 236;
const READABLE_ZOOM = 0.8;
const EDGE_STYLE = {
  next: { stroke: '#1a5fd0' },
  nextTrue: { stroke: '#1f8a4c' },
  nextFalse: { stroke: '#6b7a90', strokeDasharray: '5 4' },
  onError: { stroke: '#d6334a', strokeDasharray: '5 4' },
};
// Main path leaves from the centre so a straight chain of steps draws as a straight line.
const HANDLE_LEFT = { next: '50%', nextTrue: '30%', onError: '84%', nextFalse: '74%' };

const StepNode = memo(function StepNode({ data, selected }) {
  const t = stepType(data.action);
  return (
    <div
      className={`flow-step tone-${stepTone(data.action)} ${selected ? 'is-selected' : ''} ${data.issue ? 'has-issue' : ''} ${data.loose ? 'is-loose' : ''}`}
      style={{ width: NODE_WIDTH }}
      data-step-id={data.id}
      title={data.issue || undefined}
    >
      <Handle type="target" position={Position.Top} id="in" className="flow-handle" />
      <div className="flow-step-head">
        <span className="flow-step-icon">
          <i className={`bi ${t.icon}`} aria-hidden="true" />
        </span>
        <span className="flow-step-label">{t.label}</span>
        {data.loose && <span className="flow-step-flag">Not connected</span>}
        {data.issue && <i className="bi bi-exclamation-triangle-fill text-danger ms-auto" aria-label="Has an issue" />}
      </div>
      <div className="flow-step-summary" title={data.summary}>
        {data.summary}
      </div>
      <div className="flow-step-edges">
        {edgesFor(data.action).map((e) => (
          <span key={e.key} className={`flow-edge-tag edge-${e.key}`} style={{ left: HANDLE_LEFT[e.key] }}>
            {e.label}
          </span>
        ))}
      </div>
      {edgesFor(data.action).map((e) => (
        <Handle
          key={e.key}
          type="source"
          position={Position.Bottom}
          id={e.key}
          className={`flow-handle handle-${e.key}`}
          style={{ left: HANDLE_LEFT[e.key] }}
        />
      ))}
    </div>
  );
});

const StartNode = memo(function StartNode({ data }) {
  return (
    <div className="flow-start" style={{ width: NODE_WIDTH }}>
      <div className="flow-step-head">
        <span className="flow-step-icon">
          <i className="bi bi-lightning-charge-fill" aria-hidden="true" />
        </span>
        <span className="flow-step-label">Start</span>
        {data.triggers.length > 0 && <span className="flow-start-count">{data.triggers.length} trigger{data.triggers.length === 1 ? '' : 's'}</span>}
      </div>
      <div className="flow-start-triggers">
        {data.triggers.length ? (
          data.triggers.map((tr) => (
            <div key={tr} className="flow-start-trigger" title={tr}>
              When {tr}
            </div>
          ))
        ) : (
          <div className="flow-start-trigger is-empty">Not started by any event yet</div>
        )}
      </div>
      <Handle type="source" position={Position.Bottom} id="start" className="flow-handle handle-next" />
    </div>
  );
});

const NODE_TYPES = { step: StepNode, start: StartNode };

function Flow({ workflow, design, triggers, selectedStepId, issuesByStep, onSelectStep, onConnect, onDisconnect, onDeleteSteps, readOnly }) {
  const flow = useReactFlow();
  const [showMap, setShowMap] = useState(false);
  const [jumpId, setJumpId] = useState('');
  const jumpTo = (id) => {
    const pos = positions[id];
    if (!pos) return;
    flow.setCenter(pos.x + NODE_WIDTH / 2, pos.y + 50, { zoom: 1, duration: 350 });
    if (id !== 'start') onSelectStep(id);
    setJumpId(id);
  };
  const { positions, unreachable } = useMemo(() => layoutWorkflow(workflow), [workflow]);
  const nodes = useMemo(
    () => [
      { id: 'start', type: 'start', position: positions.start, data: { triggers }, selectable: false, deletable: false },
      ...workflow.nodes.map((n) => ({
        id: n.id,
        type: 'step',
        position: positions[n.id] || { x: 0, y: 0 },
        selected: n.id === selectedStepId,
        data: { id: n.id, action: n.action, summary: stepSummary(n, design), issue: issuesByStep[n.id], loose: unreachable.includes(n.id) },
      })),
    ],
    [workflow, design, positions, unreachable, triggers, selectedStepId, issuesByStep],
  );
  const edges = useMemo(() => {
    const list = [];
    if (workflow.start)
      list.push({
        id: 'start:start',
        source: 'start',
        sourceHandle: 'start',
        target: workflow.start,
        type: 'smoothstep',
        pathOptions: { borderRadius: 14 },
        style: { ...EDGE_STYLE.next, strokeWidth: 1.8 },
        markerEnd: { type: MarkerType.ArrowClosed, color: EDGE_STYLE.next.stroke },
      });
    workflow.nodes.forEach((n) =>
      edgesFor(n.action).forEach((e) => {
        if (!n[e.key]) return;
        list.push({
          id: `${n.id}:${e.key}`,
          source: n.id,
          sourceHandle: e.key,
          target: n[e.key],
          type: 'smoothstep',
          pathOptions: { borderRadius: 14 },
          label: e.key === 'next' ? undefined : e.label,
          labelStyle: { fontSize: 11, fontWeight: 600, fill: EDGE_STYLE[e.key].stroke },
          labelBgStyle: { fill: '#ffffff', stroke: EDGE_STYLE[e.key].stroke, strokeWidth: 0.6 },
          labelBgPadding: [6, 3],
          labelBgBorderRadius: 8,
          style: { ...EDGE_STYLE[e.key], strokeWidth: 1.8 },
          markerEnd: { type: MarkerType.ArrowClosed, color: EDGE_STYLE[e.key].stroke },
          data: { from: n.id, key: e.key },
        });
      }),
    );
    return list;
  }, [workflow]);

  // Re-fit when steps are added or removed (the layout is automatic). Never shrink below a readable
  // size: a wide action is shown from its start (top left) and can be panned or zoomed out.
  useEffect(() => {
    const t = setTimeout(() => {
      flow.fitView({ padding: 0.15, maxZoom: 1 });
      if (flow.getViewport().zoom < READABLE_ZOOM) flow.setViewport({ x: 32, y: 24, zoom: READABLE_ZOOM }, { duration: 150 });
    }, 30);
    return () => clearTimeout(t);
  }, [workflow.id, workflow.nodes.length, flow]);

  useEffect(() => {
    if (selectedStepId && positions[selectedStepId]) {
      const pos = positions[selectedStepId];
      flow.setCenter(pos.x + NODE_WIDTH / 2, pos.y + 50, { zoom: 1, duration: 300 });
    }
  }, [selectedStepId]);

  return (
    <div className="flow-navigation-shell">
      <div className="flow-navigation-bar" role="toolbar" aria-label="Workflow navigation">
        <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => flow.fitView({ padding: 0.2, maxZoom: 1, duration: 300 })} title="Fit all workflow steps"><i className="bi bi-arrows-angle-contract" /> Fit all</button>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => jumpTo('start')} title="Go to workflow start"><i className="bi bi-house" /> Start</button>
        <label className="visually-hidden" htmlFor="flow-step-jump">Go to workflow step</label>
        <select id="flow-step-jump" className="form-select form-select-sm flow-jump-select" value={jumpId} onChange={(e) => { if (e.target.value) jumpTo(e.target.value); }}>
          <option value="">Jump to step…</option>
          {workflow.nodes.map((n, i) => <option key={n.id} value={n.id}>{i + 1}. {stepType(n.action).label} — {stepSummary(n, design).slice(0, 55)}</option>)}
        </select>
        <button type="button" className={`btn btn-sm ${showMap ? 'btn-primary' : 'btn-outline-secondary'}`} onClick={() => setShowMap((v) => !v)} aria-pressed={showMap} title="Toggle workflow minimap"><i className="bi bi-map" /> Minimap</button>
        <span className="flow-navigation-count">{workflow.nodes.length} steps</span>
      </div>
      <div className="flow-navigation-stage">
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={NODE_TYPES}
      nodesDraggable={false}
      nodesConnectable={!readOnly}
      elementsSelectable
      deleteKeyCode={readOnly ? null : ['Delete', 'Backspace']}
      onNodeClick={(_, node) => onSelectStep(node.id === 'start' ? null : node.id)}
      onPaneClick={() => onSelectStep(null)}
      onConnect={(c) => !readOnly && onConnect(c.source, c.sourceHandle, c.target)}
      onEdgesDelete={(list) =>
        !readOnly && list.forEach((e) => (e.source === 'start' ? onDisconnect('start', 'start') : onDisconnect(e.data.from, e.data.key)))
      }
      onNodesDelete={(list) => !readOnly && onDeleteSteps(list.map((n) => n.id).filter((id) => id !== 'start'))}
      minZoom={0.3}
      maxZoom={1.5}
      proOptions={{ hideAttribution: true }}
    >
      <Background gap={18} size={1.4} color="#c3d1e6" />
      <Controls showInteractive={false} />
      {showMap && <MiniMap pannable zoomable nodeColor={(node) => node.id === 'start' ? '#1f8a4c' : '#1a5fd0'} maskColor="rgba(240,245,251,0.65)" />}
    </ReactFlow>
      </div>
    </div>
  );
}

/** The action's steps as a flowchart (React Flow - frozen choice for the event workflow designer). */
export default function FlowCanvas(props) {
  return (
    <div className="flow-canvas" aria-label="Action steps" data-testid="flow-canvas">
      <ReactFlowProvider>
        <Flow {...props} />
      </ReactFlowProvider>
    </div>
  );
}
