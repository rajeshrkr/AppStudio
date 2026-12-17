import { useCallback, useEffect, useMemo, useState } from 'react';
import ConfirmDialog from '../../../shared/components/feedback/ConfirmDialog';
import { addedEventPhrase, eventsForNode } from '../model/catalogModel';
import { allNodes } from '../model/treeOps';
import {
  STEP_TYPES,
  addStep,
  insertSpCallTemplate,
  insertStepCopy,
  stepType,
  missingReferences,
  bindEvent,
  connect,
  createWorkflow,
  deleteWorkflow,
  findWorkflow,
  removeStep,
  renameWorkflow,
  updateStep,
  workflowUsage,
  wouldCycle,
} from '../model/workflowOps';
import { groupStepTypes } from './stepStyle';
import FlowCanvas from './FlowCanvas';
import WorkflowDebugInspector from './WorkflowDebugInspector';
import SpTemplateDialog from './SpTemplateDialog';
import StepPanel from './StepPanel';
import VariablesPanel from './VariablesPanel';
import { EVENT_PHRASE, SCREEN_EVENT_PHRASE, triggerText } from './stepMeta';

const POINTER = /^\/workflows\/(\d+)(?:\/nodes\/(\d+))?/;

/** Issues of the last validation, by workflow id and step id. */
function issueIndex(design, issues) {
  const byWorkflow = {};
  const byStep = {};
  (issues || []).forEach((i) => {
    const m = POINTER.exec(i.field || '');
    if (!m) return;
    const wf = (design.workflows || [])[Number(m[1])];
    if (!wf) return;
    byWorkflow[wf.id] = (byWorkflow[wf.id] || 0) + 1;
    if (m[2] !== undefined && wf.nodes && wf.nodes[Number(m[2])]) byStep[wf.nodes[Number(m[2])].id] = i.message;
  });
  return { byWorkflow, byStep };
}

/** The last step on the main path (next / Yes) from the start: where a new step is added by default. */
function lastOnMainPath(wf) {
  const byId = new Map(wf.nodes.map((n) => [n.id, n]));
  let id = wf.start;
  const seen = new Set();
  while (id && byId.has(id) && !seen.has(id)) {
    seen.add(id);
    const n = byId.get(id);
    const next = ['Condition', 'ResponseCondition'].includes(n.action) ? n.nextTrue : n.next;
    if (!next || !byId.has(next)) return n;
    id = next;
  }
  return null;
}

function NameInput({ workflow, onRename }) {
  const [text, setText] = useState(workflow.name);
  useEffect(() => setText(workflow.name), [workflow.id, workflow.name]);
  const commit = () => {
    const t = text.trim();
    if (t && t !== workflow.name) onRename(t.slice(0, 100));
    else setText(workflow.name);
  };
  return (
    <input
      className="form-control form-control-sm action-name"
      aria-label="Action name"
      value={text}
      maxLength={100}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  );
}

/** Which events run this action, and adding / removing them. */
function TriggersEditor({ design, workflow, apply, readOnly }) {
  const uses = workflowUsage(design, workflow.id);
  const choices = useMemo(() => {
    const list = Object.keys(SCREEN_EVENT_PHRASE).map((event) => ({
      key: `screen|${event}`,
      componentId: null,
      event,
      label: `${SCREEN_EVENT_PHRASE[event]}`,
    }));
    allNodes(design).forEach(({ node }) =>
      eventsForNode(node).forEach((event) =>
        list.push({ key: `${node.id}|${event}`, componentId: node.id, event, label: `${node.name} ${EVENT_PHRASE[event] || addedEventPhrase(node, event) || event}` }),
      ),
    );
    return list;
  }, [design]);
  const currentOf = (c) =>
    c.componentId ? allNodes(design).find((x) => x.node.id === c.componentId)?.node.events?.[c.event] : design.screen?.events?.[c.event];
  const free = choices.filter((c) => currentOf(c) !== workflow.id);
  const nameOf = (id) => (design.workflows || []).find((w) => w.id === id)?.name;

  return (
    <div className="triggers">
      {uses.length === 0 && <p className="designer-hint mb-2">Nothing runs this action yet. Choose an event below, or in a component&apos;s Events tab.</p>}
      {uses.map((u) => (
        <div className="trigger-row" key={`${u.id}|${u.event}`}>
          <i className="bi bi-lightning-charge" aria-hidden="true" />
          <span>When {triggerText(u)}</span>
          {!readOnly && (
            <button
              type="button"
              className="btn btn-sm btn-link text-danger p-0 ms-auto"
              aria-label={`Remove trigger ${triggerText(u)}`}
              onClick={() => apply(bindEvent(design, u.id, u.event, null))}
            >
              <i className="bi bi-x-lg" aria-hidden="true" />
            </button>
          )}
        </div>
      ))}
      {!readOnly && (
        <select
          className="form-select form-select-sm mt-2"
          aria-label="Add a trigger"
          value=""
          onChange={(e) => {
            const c = choices.find((x) => x.key === e.target.value);
            if (c) apply(bindEvent(design, c.componentId, c.event, workflow.id));
          }}
        >
          <option value="">+ Run this action when…</option>
          {free.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
              {currentOf(c) ? ` (replaces "${nameOf(currentOf(c)) || currentOf(c)}")` : ''}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

/**
 * Action editor (Phase 4, FR-WF-001..005): a screen's actions as flowcharts of steps (React Flow), with
 * per-step settings, triggers and screen variables. Every change goes through the designer's undo history.
 */
const CLIPBOARD_KEY = 'rnlcs.stepClipboard';
let memoryClipboard = null;
/** The copied step ({ action, args }), from this tab's session storage when available. */
function readStepClipboard() {
  try {
    const raw = window.sessionStorage.getItem(CLIPBOARD_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* storage unavailable */
  }
  return memoryClipboard;
}
function writeStepClipboard(copied) {
  memoryClipboard = copied;
  try {
    window.sessionStorage.setItem(CLIPBOARD_KEY, JSON.stringify(copied));
  } catch {
    /* storage unavailable: the in-memory copy is used */
  }
}

export default function ActionsWorkspace({ history, dispatch, readOnly = false, notify, routes, issues, focus, onFocusHandled }) {
  const design = history.present;
  const workflows = useMemo(() => design.workflows || [], [design.workflows]);
  const [workflowId, setWorkflowId] = useState(workflows[0]?.id || null);
  const [stepId, setStepId] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [showActions, setShowActions] = useState(true);
  const [showSettings, setShowSettings] = useState(true);
  const [focusMode, setFocusMode] = useState(false);
  const [actionSearch, setActionSearch] = useState('');
  const [stepSearch, setStepSearch] = useState('');
  const [showInspector, setShowInspector] = useState(false);

  const apply = useCallback((next, opts = {}) => dispatch({ type: 'apply', design: next, ...opts }), [dispatch]);

  useEffect(() => {
    if (!focus) return;
    if (focus.workflowId) setWorkflowId(focus.workflowId);
    setStepId(focus.stepId || null);
    if (onFocusHandled) onFocusHandled();
  }, [focus, onFocusHandled]);

  // Copy / paste of steps: kept for the session (also across actions and screens).
  const [clipboard, setClipboard] = useState(() => readStepClipboard());
  const copyStep = useCallback(() => {
    const current = findWorkflow(design, workflowId);
    const node = current && current.nodes.find((n) => n.id === stepId);
    if (!node) return;
    const copied = { action: node.action, args: JSON.parse(JSON.stringify(node.args || {})) };
    writeStepClipboard(copied);
    setClipboard(copied);
    notify(`Copied "${stepType(node.action).label}". Select where it should go and paste (Ctrl+V).`);
  }, [design, workflowId, stepId, notify]);
  const pasteStep = useCallback(() => {
    const current = findWorkflow(design, workflowId);
    const copied = readStepClipboard() || clipboard;
    if (!current || !copied || readOnly) return;
    const after = (stepId && current.nodes.find((n) => n.id === stepId)) || lastOnMainPath(current);
    const edge = after && ['Condition', 'ResponseCondition'].includes(after.action) ? 'nextTrue' : 'next';
    const r = insertStepCopy(design, current.id, copied, after ? after.id : null, edge);
    apply(r.design);
    setStepId(r.nodeId);
    const missing = missingReferences(design, copied.args);
    if (missing.length) notify(`Pasted. Check its settings: it refers to ${missing.join(', ')}, which is not on this screen.`, 'error');
  }, [design, workflowId, stepId, clipboard, readOnly, apply, notify]);

  useEffect(() => {
    const onKey = (e) => {
      const el = e.target;
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.closest('.code-editor'))) return;
      if (document.querySelector('.app-modal-backdrop') || readOnly) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        dispatch({ type: 'undo' });
      } else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        dispatch({ type: 'redo' });
      } else if (mod && e.key.toLowerCase() === 'c' && stepId && !String(window.getSelection?.() || '')) {
        e.preventDefault();
        copyStep();
      } else if (mod && e.key.toLowerCase() === 'v' && workflowId) {
        e.preventDefault();
        pasteStep();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dispatch, readOnly, stepId, workflowId, copyStep, pasteStep]);

  const workflow = findWorkflow(design, workflowId) || null;
  const filteredWorkflows = workflows.filter((w) => w.name.toLowerCase().includes(actionSearch.trim().toLowerCase()));
  const stepGroups = groupStepTypes(STEP_TYPES);
  const filteredStepGroups = stepGroups.map((g) => ({ ...g, items: g.items.filter((t) => `${t.label} ${t.help || ''}`.toLowerCase().includes(stepSearch.trim().toLowerCase())) })).filter((g) => g.items.length);
  useEffect(() => {
    if (!workflow && workflows.length) setWorkflowId(workflows[0].id);
  }, [workflow, workflows]);
  const step = workflow && stepId ? workflow.nodes.find((n) => n.id === stepId) : null;
  const { byWorkflow, byStep } = useMemo(() => issueIndex(design, issues), [design, issues]);
  const triggers = useMemo(() => (workflow ? workflowUsage(design, workflow.id).map(triggerText) : []), [design, workflow]);

  const newAction = () => {
    const r = createWorkflow(design, 'New action');
    apply(r.design);
    setWorkflowId(r.workflowId);
    setStepId(null);
  };
  const add = (action) => {
    if (!workflow || readOnly) return;
    const after = step || lastOnMainPath(workflow);
    const edge = after && ['Condition', 'ResponseCondition'].includes(after.action) ? 'nextTrue' : 'next';
    const r = addStep(design, workflow.id, action, after ? after.id : null, edge);
    apply(r.design);
    setStepId(r.nodeId);
  };
  const [templateOpen, setTemplateOpen] = useState(false);
  const insertTemplate = (options) => {
    if (!workflow || readOnly) return;
    const after = step || lastOnMainPath(workflow);
    const edge = after && ['Condition', 'ResponseCondition'].includes(after.action) ? 'nextTrue' : 'next';
    try {
      const r = insertSpCallTemplate(design, workflow.id, after ? after.id : null, edge, options);
      apply(r.design);
      setStepId(r.nodeId);
      setTemplateOpen(false);
    } catch (e) {
      notify(e.message, 'error');
    }
  };
  const removeSteps = (ids) => {
    let next = design;
    ids.forEach((id) => {
      next = removeStep(next, workflow.id, id);
    });
    apply(next);
    setStepId(null);
  };
  const onConnect = (from, edge, to) => {
    if (from !== 'start' && wouldCycle(workflow, from, to)) {
      notify('That would make a loop. Loops are not supported in the POC.', 'error');
      return;
    }
    apply(connect(design, workflow.id, from, from === 'start' ? 'start' : edge, to));
  };
  const onDisconnect = (from, edge) => apply(connect(design, workflow.id, from, edge, null));
  const deleteAction = () => {
    apply(deleteWorkflow(design, workflow.id));
    setPendingDelete(null);
    setStepId(null);
    setWorkflowId(workflows.find((w) => w.id !== workflow.id)?.id || null);
  };
  const variableUsed = (id) => JSON.stringify({ w: design.workflows, d: design.dataSources }).includes(`"${id}"`);

  return (
    <div className={`actions-workspace actions-workspace-v59 actions-workspace-v61 ${readOnly ? 'is-readonly' : ''} ${showActions && !focusMode ? '' : 'hide-actions'} ${showSettings && !focusMode ? '' : 'hide-settings'} ${focusMode ? 'focus-flow' : ''}`}>
      <aside className="designer-panel actions-left" aria-label="Actions and variables">
        <div className="actions-left-head">
          <span>Actions ({workflows.length})</span>
          {!readOnly && (
            <button type="button" className="btn btn-sm btn-primary" onClick={newAction}>
              <i className="bi bi-plus-lg me-1" aria-hidden="true" />
              New action
            </button>
          )}
        </div>
        <div className="px-2 pt-2"><input className="form-control form-control-sm" aria-label="Search actions" placeholder="Find action..." value={actionSearch} onChange={(e) => setActionSearch(e.target.value)} /></div>
        <div className="designer-scroll">
          <ul className="action-list" role="listbox" aria-label="Actions">
            {filteredWorkflows.map((w) => {
              const uses = workflowUsage(design, w.id);
              return (
                <li key={w.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={w.id === workflowId}
                    data-action-id={w.id}
                    className={`action-item ${w.id === workflowId ? 'active' : ''}`}
                    onClick={() => {
                      setWorkflowId(w.id);
                      setStepId(null);
                    }}
                  >
                    <span className="action-item-name">{w.name}</span>
                    {byWorkflow[w.id] ? <span className="badge text-bg-danger ms-auto">{byWorkflow[w.id]}</span> : null}
                    <span className="action-item-meta">
                      {w.nodes.length} step{w.nodes.length === 1 ? '' : 's'} ·{' '}
                      {uses.length ? triggerText(uses[0]) + (uses.length > 1 ? ` +${uses.length - 1}` : '') : 'no trigger'}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {workflows.length === 0 && (
            <p className="designer-hint px-3">No actions yet. An action is what happens when a button is pressed, a value changes or the screen opens.</p>
          )}
          <div className="actions-section-title">Variables</div>
          <div className="px-3 pb-3">
            <VariablesPanel
              design={design}
              readOnly={readOnly}
              isUsed={variableUsed}
              onChange={(variables) => apply({ ...design, variables }, { key: 'variables' })}
            />
          </div>
        </div>
      </aside>

      <section className="actions-stage" aria-label="Action editor">
        {workflow ? (
          <>
            <div className="actions-toolbar">
              <div className="actions-view-controls" role="group" aria-label="Workflow view controls">
                <button type="button" className={`btn btn-sm ${showActions && !focusMode ? 'btn-outline-primary' : 'btn-light-cancel'}`} onClick={() => { setFocusMode(false); setShowActions((v) => !v); }} title="Show or hide action list" aria-pressed={showActions && !focusMode}><i className="bi bi-layout-sidebar-inset" /> <span className="actions-control-label">Actions</span></button>
                <button type="button" className={`btn btn-sm ${showSettings && !focusMode ? 'btn-outline-primary' : 'btn-light-cancel'}`} onClick={() => { setFocusMode(false); setShowSettings((v) => !v); }} title="Show or hide step settings" aria-pressed={showSettings && !focusMode}><i className="bi bi-layout-sidebar-inset-reverse" /> <span className="actions-control-label">Settings</span></button>
                <button type="button" className={`btn btn-sm ${focusMode ? 'btn-primary' : 'btn-light-cancel'}`} onClick={() => setFocusMode((v) => !v)} title="Focus on workflow canvas" aria-pressed={focusMode}><i className="bi bi-arrows-fullscreen" /> <span className="actions-control-label">Focus</span></button>
              </div>
              <button type="button" className={`btn btn-sm ${showInspector ? 'btn-primary' : 'btn-outline-secondary'}`} aria-pressed={showInspector} onClick={() => setShowInspector((v) => !v)} title="Inspect workflow issues"><i className="bi bi-bug me-1" /> Inspector</button>
              <span className="actions-toolbar-icon" aria-hidden="true">
                <i className="bi bi-diagram-3" />
              </span>
              <NameInput workflow={workflow} onRename={(name) => apply(renameWorkflow(design, workflow.id, name))} />
              <span className="actions-toolbar-meta">
                {workflow.nodes.length} step{workflow.nodes.length === 1 ? '' : 's'}
              </span>
              <div className="btn-group btn-group-sm" role="group" aria-label="Copy and paste steps">
                <button type="button" className="btn btn-light-cancel" title="Copy the selected step (Ctrl+C)" disabled={!step} onClick={copyStep}>
                  <i className="bi bi-copy" /> Copy
                </button>
                <button
                  type="button"
                  className="btn btn-light-cancel"
                  title={clipboard ? `Paste "${stepType(clipboard.action).label}" ${step ? 'after the selected step' : 'at the end'} (Ctrl+V)` : 'Copy a step first'}
                  disabled={readOnly || !clipboard}
                  onClick={pasteStep}
                >
                  <i className="bi bi-clipboard-plus" /> Paste
                </button>
              </div>
              <div className="btn-group btn-group-sm" role="group" aria-label="History">
                <button
                  type="button"
                  className="btn btn-light-cancel"
                  title="Undo (Ctrl+Z)"
                  disabled={readOnly || !history.past.length}
                  onClick={() => dispatch({ type: 'undo' })}
                >
                  <i className="bi bi-arrow-counterclockwise" /> Undo
                </button>
                <button
                  type="button"
                  className="btn btn-light-cancel"
                  title="Redo (Ctrl+Y)"
                  disabled={readOnly || !history.future.length}
                  onClick={() => dispatch({ type: 'redo' })}
                >
                  <i className="bi bi-arrow-clockwise" /> Redo
                </button>
              </div>
              {!readOnly && (
                <button
                  type="button"
                  className="btn btn-sm btn-outline-danger"
                  onClick={() => {
                    const uses = workflowUsage(design, workflow.id);
                    if (uses.length) setPendingDelete(uses);
                    else deleteAction();
                  }}
                >
                  <i className="bi bi-trash me-1" aria-hidden="true" />
                  Delete action
                </button>
              )}
            </div>
            {!readOnly && (
              <div className="step-palette step-palette-compact" role="toolbar" aria-label="Add a workflow step">
                <span className="step-palette-label"><i className="bi bi-plus-circle me-1" />{step ? 'Insert after selected:' : 'Insert step:'}</span>
                <select className="form-select form-select-sm step-picker" aria-label="Choose workflow step" value="" onChange={(e) => { if (e.target.value) add(e.target.value); }}>
                  <option value="">Choose step type...</option>
                  {stepGroups.map((g) => <optgroup label={g.label} key={g.key}>{g.items.map((t) => <option value={t.action} key={t.action}>{t.label}</option>)}</optgroup>)}
                </select>
                <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => setTemplateOpen(true)} title="Insert stored procedure handling template"><i className="bi bi-magic me-1" /> SP template</button>
                <details className="step-picker-browse">
                  <summary className="btn btn-sm btn-light-cancel">Browse steps <i className="bi bi-chevron-down" /></summary>
                  <div className="step-picker-menu">
                    <input className="form-control form-control-sm mb-2" aria-label="Filter step types" placeholder="Search step types..." value={stepSearch} onChange={(e) => setStepSearch(e.target.value)} />
                    {filteredStepGroups.map((g) => <div key={g.key} className="mb-2"><div className="step-picker-group-title">{g.label}</div><div className="step-picker-items">{g.items.map((t) => <button key={t.action} type="button" className="btn btn-sm btn-light-cancel" title={t.help} onClick={() => add(t.action)}><i className={`bi ${t.icon} me-1`} />{t.label}</button>)}</div></div>)}
                    {!filteredStepGroups.length && <span className="text-muted small">No matching step types.</span>}
                  </div>
                </details>
                <span className="ms-auto small text-muted">Canvas scrolls independently · use Focus for more space</span>
              </div>
            )}
            <div className="workflow-debug-layout">
            <FlowCanvas
              workflow={workflow}
              design={design}
              triggers={triggers}
              selectedStepId={stepId}
              issuesByStep={byStep}
              readOnly={readOnly}
              onSelectStep={setStepId}
              onConnect={onConnect}
              onDisconnect={onDisconnect}
              onDeleteSteps={removeSteps}
            />
            {showInspector && <WorkflowDebugInspector workflow={workflow} issuesByStep={byStep} onNavigate={(id) => { setStepId(id); if (id) setShowSettings(true); }} onClose={() => setShowInspector(false)} />}
            </div>
          </>
        ) : (
          <div className="actions-empty">
            <i className="bi bi-diagram-3" aria-hidden="true" />
            <p>Create an action, add steps such as Validate, Call data source and Show message, then choose the event that runs it.</p>
            {!readOnly && (
              <button type="button" className="btn btn-primary" onClick={newAction}>
                <i className="bi bi-plus-lg me-1" aria-hidden="true" />
                New action
              </button>
            )}
          </div>
        )}
      </section>

      <aside className="designer-panel actions-right" aria-label="Step settings">
        <fieldset disabled={readOnly} className="m-0 p-0 border-0 designer-scroll">
          {workflow && step ? (
            <StepPanel
              key={step.id}
              design={design}
              workflow={workflow}
              node={step}
              routes={routes}
              notify={notify}
              onChange={(next) => apply(updateStep(design, workflow.id, step.id, next), { key: `step:${step.id}` })}
              onDelete={() => removeSteps([step.id])}
            />
          ) : workflow ? (
            <div className="prop-panel">
              <div className="prop-head runs-when-head">
                <i className="bi bi-lightning-charge" aria-hidden="true" />
                <div>
                  <div className="fw-semibold">Runs when</div>
                  <div className="text-mono text-muted">{workflow.id}</div>
                </div>
              </div>
              <div className="prop-body">
                <TriggersEditor design={design} workflow={workflow} apply={apply} readOnly={readOnly} />
                <p className="designer-hint actions-help mt-3">
                  <i className="bi bi-info-circle me-1" aria-hidden="true" />
                  Select a step to change it. Drag from a step&apos;s dots to another step to connect them; select a connection or step and press Delete to
                  remove it. Steps run top to bottom; a red path runs when a step fails, is invalid or is cancelled.
                </p>
              </div>
            </div>
          ) : (
            <p className="designer-hint p-3">Actions belong to this screen and are saved with its design.</p>
          )}
        </fieldset>
      </aside>

      <SpTemplateDialog
        show={templateOpen}
        design={design}
        routes={routes}
        afterSelected={Boolean(step)}
        onInsert={insertTemplate}
        onCancel={() => setTemplateOpen(false)}
      />

      <ConfirmDialog show={Boolean(pendingDelete)} title="Delete action" confirmLabel="Delete" onConfirm={deleteAction} onCancel={() => setPendingDelete(null)}>
        <strong>{workflow?.name}</strong> runs when:
        <ul className="mt-2 mb-2">
          {(pendingDelete || []).map((u) => (
            <li key={`${u.id}|${u.event}`}>{triggerText(u)}</li>
          ))}
        </ul>
        Those events will run nothing after you delete it. You can undo this.
      </ConfirmDialog>
    </div>
  );
}
