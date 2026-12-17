import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DndContext, DragOverlay, DESIGNER_MEASURING, createInnermostCollision, pointerOf, useDesignerSensors } from './dnd/dndAdapter';
import { DesignerContext, ROOT_REF } from './DesignerContext';
import { getDef } from './model/catalogModel';
import {
  allNodes,
  canPlace,
  createNode,
  duplicateNode,
  findNode,
  findReferences,
  insertNode,
  insertionPoint,
  listLength,
  moveNode,
  nudgeNode,
  removeNode,
  setColumnsCount,
  setTabs,
  subtreeIds,
  updateNode,
} from './model/treeOps';
import { DropZone } from './canvas/CanvasTree';
import ComponentPalette from './panels/ComponentPalette';
import OutlinePanel from './panels/OutlinePanel';
import PropertyPanel from './properties/PropertyPanel';
import ConfirmDialog from '../../shared/components/feedback/ConfirmDialog';
import DesignerSidePanel from './components/DesignerSidePanel';
import { bindEvent, createWorkflow } from './model/workflowOps';
import { fillOptionsFromProcedure as bindOptionsToProcedure } from './model/dataSourceOps';
import { buildFormFromProcedure } from './model/formFromProcedure';
import { buildDetailFromProcedure } from './model/detailFromProcedure';
import { applyScreenTemplate } from './model/screenTemplates';
import ScreenTemplateDialog from './panels/ScreenTemplateDialog';
import { EVENT_PHRASE } from './actions/stepMeta';
import CanvasDecoration from './canvas/CanvasDecoration';
import { theme as appTheme } from '@app-template/theme/theme';
import { backgroundCss } from '@app-template/services/screenBackground';
import { resourceUrl, useResourceVersion } from '@app-template/services/resources';
import { fitCanvasPhone, useElementSize } from '../../shared/hooks/useAvailableSize';

export const DEVICES = { phone: { label: 'Phone', width: 390, icon: 'bi-phone' }, tablet: { label: 'Tablet', width: 768, icon: 'bi-tablet' } };

const isTyping = (el) => el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
const clean = (obj) => (obj && Object.keys(obj).length ? obj : undefined);

/**
 * Visual designer workspace (Phase 2B): palette/outline, canvas, and the property/style/events panel.
 * All edits are pure tree operations dispatched to the undo/redo history.
 */
export default function DesignerWorkspace({
  history,
  dispatch,
  device,
  onDeviceChange,
  rightTabs,
  rightTab,
  onRightTab,
  renderRight,
  readOnly = false,
  notify,
  onOpenAction,
}) {
  useResourceVersion(); // the background picture (a project asset) arrives after the canvas is drawn
  const design = history.present;
  const selectedId = history.selectedId;
  const [leftTab, setLeftTab] = useState('components');
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [indicator, setIndicator] = useState(null);
  const [dragLabel, setDragLabel] = useState(null);
  const [activeTabs, setActiveTabs] = useState({});
  const [pendingDelete, setPendingDelete] = useState(null);
  // Live data preview (Phase 3): data source id -> { componentId: { property: value } }
  const [liveBySource, setLiveBySource] = useState({});
  const excluded = useRef(new Set());
  const sensors = useDesignerSensors();
  const collision = useMemo(() => createInnermostCollision(() => excluded.current), []);

  const nodes = useMemo(() => allNodes(design), [design]);
  const live = useMemo(() => {
    const merged = {};
    Object.values(liveBySource).forEach((values) =>
      Object.entries(values).forEach(([id, props]) => {
        merged[id] = { ...(merged[id] || {}), ...props };
      }),
    );
    return merged;
  }, [liveBySource]);
  const liveCount = Object.keys(live).length;
  const nameById = useMemo(() => new Map(nodes.map((x) => [x.node.id, x.node.name])), [nodes]);
  const layoutWidth = DEVICES[device].width;
  // The phone fills the canvas height and is drawn smaller on short (laptop) screens.
  const [canvasRef, canvasSize] = useElementSize();
  const [frameRef, frameSize] = useElementSize();
  const phoneFit = fitCanvasPhone({ deviceWidth: layoutWidth, canvasWidth: canvasSize.width, canvasHeight: canvasSize.height });

  const apply = useCallback((next, opts = {}) => dispatch({ type: 'apply', design: next, ...opts }), [dispatch]);
  const select = useCallback((id) => dispatch({ type: 'select', id }), [dispatch]);

  const place = useCallback(
    (node, ref, index, movingId = null) => {
      const check = canPlace(design, node, ref, movingId);
      if (!check.ok) {
        notify(check.reason, 'error');
        return false;
      }
      if (movingId) apply(moveNode(design, movingId, ref, index), { select: movingId });
      else apply(insertNode(design, ref, index, node), { select: node.id });
      return true;
    },
    [design, apply, notify],
  );

  const actions = useMemo(
    () => ({
      insertFromPalette(item) {
        if (readOnly) return;
        const node = createNode(design, item.type, item.presetProps);
        if (item.masterComponentId) node.masterComponentId = item.masterComponentId;
        const { ref, index } = insertionPoint(design, selectedId, activeTabs);
        place(node, ref, index);
      },
      nudge(id, delta) {
        if (!readOnly) apply(nudgeNode(design, id, delta), { select: id });
      },
      duplicate(id) {
        if (readOnly) return;
        const { design: next, newId, reason } = duplicateNode(design, id);
        if (!newId) notify(reason || 'Could not duplicate.', 'error');
        else apply(next, { select: newId });
      },
      remove(id) {
        if (readOnly) return;
        const hit = findNode(design, id);
        if (!hit) return;
        const refs = findReferences(design, subtreeIds(hit.node));
        if (refs.length) setPendingDelete({ id, name: hit.node.name, refs });
        else apply(removeNode(design, id), { select: null });
      },
      confirmRemove() {
        if (!pendingDelete) return;
        apply(removeNode(design, pendingDelete.id), { select: null });
        setPendingDelete(null);
      },
      rename(id, name) {
        apply(
          updateNode(design, id, (n) => {
            n.name = name;
          }),
          { key: `${id}:name` },
        );
      },
      setProp(id, key, value) {
        const hit = findNode(design, id);
        if (!hit) return;
        if (hit.node.type === 'Columns' && key === 'count') {
          apply(setColumnsCount(design, id, value || 1));
          return;
        }
        if (hit.node.type === 'Tabs' && key === 'tabs') {
          apply(setTabs(design, id, value || []), { key: `${id}:tabs` });
          return;
        }
        if (hit.node.type === 'StepWizard' && key === 'steps') {
          apply(setTabs(design, id, value || [], 'steps'), { key: `${id}:steps` });
          return;
        }
        apply(
          updateNode(design, id, (n) => {
            n.props = { ...n.props };
            if (value === undefined) delete n.props[key];
            else n.props[key] = value;
          }),
          { key: `${id}:props:${key}` },
        );
      },
      // Several props in one change (one undo step), e.g. Style tab alignment: direction + justifyContent + alignItems.
      setProps(id, patch) {
        apply(
          updateNode(design, id, (n) => {
            n.props = { ...n.props };
            Object.entries(patch || {}).forEach(([key, value]) => {
              if (value === undefined) delete n.props[key];
              else n.props[key] = value;
            });
          }),
          { key: `${id}:props:${Object.keys(patch || {}).sort().join(',')}` },
        );
      },
      setCommon(id, key, value) {
        apply(
          updateNode(design, id, (n) => {
            const common = { ...(n.common || {}) };
            if (value === undefined) delete common[key];
            else common[key] = value;
            n.common = clean(common);
            if (!n.common) delete n.common;
          }),
          { key: `${id}:common:${key}` },
        );
      },
      setStyle(id, key, value) {
        apply(
          updateNode(design, id, (n) => {
            const style = { ...(n.style || {}) };
            if (value === undefined) delete style[key];
            else style[key] = value;
            n.style = clean(style);
            if (!n.style) delete n.style;
          }),
          { key: `${id}:style:${key}` },
        );
      },
      resetStyle(id) {
        apply(
          updateNode(design, id, (n) => {
            delete n.style;
          }),
        );
      },
      setEvent(id, event, workflowId) {
        apply(
          updateNode(design, id, (n) => {
            const events = { ...(n.events || {}) };
            if (!workflowId) delete events[event];
            else events[event] = workflowId;
            n.events = clean(events);
            if (!n.events) delete n.events;
          }),
        );
      },
      /** Creates an action for a component event and opens it in the Action editor. */
      newActionForEvent(id, event) {
        if (readOnly) return;
        const hit = findNode(design, id);
        if (!hit) return;
        const r = createWorkflow(design, `${hit.node.name} ${EVENT_PHRASE[event] || event}`);
        apply(bindEvent(r.design, id, event, r.workflowId));
        if (onOpenAction) onOpenAction(r.workflowId);
      },
      replaceNode(id, next) {
        apply(
          updateNode(design, id, (n) => {
            Object.keys(n).forEach((k) => delete n[k]);
            Object.assign(n, next);
          }),
        );
      },
      /** Adds a form built from a stored procedure's parameters (fields, button, data source, action) as one undo step. */
      generateFormFromProcedure(options) {
        if (readOnly) return null;
        const r = buildFormFromProcedure(design, options);
        apply(r.design, { select: r.containerId });
        const count = options.fields.filter((f) => f.include).length;
        notify(`Form added: ${count} field${count === 1 ? '' : 's'}, a ${options.saveText || 'Save'} button and its action (see Actions).`, 'success');
        return r;
      },
      /** Adds (or replaces the screen with) a screen template (one undo step). */
      applyTemplate(key, options) {
        if (readOnly) return null;
        const r = applyScreenTemplate(design, key, options);
        apply(r.design, { select: r.rootIds[0] });
        notify('Template added. Change the texts, bind data and add actions; Design check shows what to polish.', 'success');
        return r;
      },
      /** Adds a card of Display Fields filled from a stored procedure's result columns (one undo step). */
      generateDetailFromProcedure(options) {
        if (readOnly) return null;
        const r = buildDetailFromProcedure(design, options);
        apply(r.design, { select: r.containerId });
        const count = r.fieldIds.length;
        notify(`Details added: ${count} field${count === 1 ? '' : 's'} filled from the stored procedure when the screen opens (see Data).`, 'success');
        return r;
      },
      /** Fills a list component's options from an allowed stored procedure (one undo step). */
      fillOptionsFromProcedure(id, options) {
        if (readOnly) return null;
        const r = bindOptionsToProcedure(design, id, options);
        apply(r.design);
        return r.dataSourceId;
      },
      /** Replaces the screen's data sources (FR-BND). `key` coalesces typing into one undo step. */
      setDataSources(list, key) {
        apply({ ...design, dataSources: list }, key ? { key: `dataSources:${key}` } : {});
      },
      setScreen(key, value) {
        apply({ ...design, screen: { ...design.screen, [key]: value } }, { key: `screen:${key}` });
      },
    }),
    [design, selectedId, activeTabs, readOnly, apply, place, notify, pendingDelete, onOpenAction],
  );

  // ---------------------------------------------------------------- keyboard shortcuts
  useEffect(() => {
    const onKey = (e) => {
      if (isTyping(e.target) || document.querySelector('.app-modal-backdrop')) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        if (!readOnly) dispatch({ type: 'undo' });
        return;
      }
      if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        if (!readOnly) dispatch({ type: 'redo' });
        return;
      }
      if (!selectedId) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        actions.remove(selectedId);
      } else if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        actions.duplicate(selectedId);
      } else if (e.altKey && e.key === 'ArrowUp') {
        e.preventDefault();
        actions.nudge(selectedId, -1);
      } else if (e.altKey && e.key === 'ArrowDown') {
        e.preventDefault();
        actions.nudge(selectedId, 1);
      } else if (e.key === 'Escape') select(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId, actions, dispatch, select, readOnly]);

  // ---------------------------------------------------------------- drag and drop
  const targetOf = (event) => {
    const over = event.over;
    if (!over) return null;
    const data = over.data.current;
    if (data.kind === 'zone') return { kind: 'zone', zoneId: over.id, ref: data.ref, index: listLength(design, data.ref) };
    if (data.kind === 'node') {
      const p = pointerOf(event);
      const before = p ? p.y < over.rect.top + over.rect.height / 2 : true;
      return { kind: 'node', id: data.id, ref: data.ref, index: before ? data.index : data.index + 1, position: before ? 'before' : 'after' };
    }
    return null;
  };

  const onDragStart = (event) => {
    const data = event.active.data.current;
    excluded.current = data.kind === 'node' ? new Set(subtreeIds(findNode(design, data.id).node)) : new Set();
    setDragLabel({ label: data.kind === 'palette' ? data.label : data.label, icon: getDef(data.type)?.icon });
  };
  const onDragMove = (event) => setIndicator(targetOf(event));
  const reset = () => {
    setIndicator(null);
    setDragLabel(null);
    excluded.current = new Set();
  };
  const onDragEnd = (event) => {
    const target = targetOf(event);
    const data = event.active.data.current;
    reset();
    if (!target || readOnly) return;
    if (data.kind === 'palette') { const node=createNode(design, data.type, data.presetProps); if(data.masterComponentId)node.masterComponentId=data.masterComponentId; place(node, target.ref, target.index); }
    else if (data.kind === 'node') {
      const hit = findNode(design, data.id);
      if (hit) place(hit.node, target.ref, target.index, data.id);
    }
  };

  const ctx = {
    design,
    readOnly,
    selectedId,
    select,
    indicator,
    nameById,
    layoutWidth,
    allNodes: nodes,
    activeTabs,
    setActiveTab: (id, tabId) => setActiveTabs((t) => ({ ...t, [id]: tabId })),
    actions,
    live,
    setLivePreview: (dataSourceId, values) =>
      setLiveBySource((prev) => {
        const next = { ...prev };
        if (values) next[dataSourceId] = values;
        else delete next[dataSourceId];
        return next;
      }),
    clearLivePreview: () => setLiveBySource({}),
    openAction: (workflowId) => onOpenAction && onOpenAction(workflowId),
    openTemplates: () => !readOnly && setTemplatesOpen(true),
  };

  return (
    <DesignerContext.Provider value={ctx}>
      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        measuring={DESIGNER_MEASURING}
        onDragStart={onDragStart}
        onDragMove={onDragMove}
        onDragOver={onDragMove}
        onDragEnd={onDragEnd}
        onDragCancel={reset}
      >
        <div className={`designer-workspace designer-flex-layout ${!paletteOpen ? 'palette-collapsed' : ''} ${!inspectorOpen ? 'inspector-collapsed' : ''} ${readOnly ? 'is-readonly' : ''}`}>
          {paletteOpen && <aside className="designer-panel designer-left" aria-label="Components and outline">
            <div className="detail-tabs mb-0 px-2" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={leftTab === 'components'}
                className={leftTab === 'components' ? 'active' : ''}
                onClick={() => setLeftTab('components')}
              >
                Components
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={leftTab === 'outline'}
                className={leftTab === 'outline' ? 'active' : ''}
                onClick={() => setLeftTab('outline')}
              >
                Outline ({nodes.length})
              </button>
            </div>
            <div className="designer-scroll">{leftTab === 'components' ? <ComponentPalette onInsert={actions.insertFromPalette} /> : <OutlinePanel />}</div>
          </aside>}

          <section className="designer-stage" aria-label="Design canvas">
            <div className="stage-toolbar">
              <div className="btn-group btn-group-sm" role="group" aria-label="Workspace panels">
                <button type="button" className={`btn ${paletteOpen ? 'btn-outline-primary' : 'btn-light-cancel'}`} onClick={() => setPaletteOpen(v => !v)} aria-expanded={paletteOpen} title={paletteOpen ? 'Collapse component panel' : 'Expand component panel'}><i className="bi bi-layout-sidebar-inset me-1" aria-hidden="true" /> Components</button>
                <button type="button" className={`btn ${inspectorOpen ? 'btn-outline-primary' : 'btn-light-cancel'}`} onClick={() => setInspectorOpen(v => !v)} aria-expanded={inspectorOpen} title={inspectorOpen ? 'Collapse properties' : 'Expand properties'}><i className="bi bi-layout-sidebar-inset-reverse me-1" aria-hidden="true" /> Properties</button>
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
              {liveCount > 0 && (
                <span className="live-chip" title="Components show data from the last preview run">
                  <i className="bi bi-broadcast me-1" aria-hidden="true" />
                  Live data on {liveCount} component{liveCount === 1 ? '' : 's'}
                  <button type="button" className="btn btn-link btn-sm p-0 ms-2" onClick={() => setLiveBySource({})}>
                    Clear
                  </button>
                </span>
              )}
              <div className="btn-group btn-group-sm" role="group" aria-label="Preview device">
                {Object.entries(DEVICES).map(([key, d]) => (
                  <button
                    key={key}
                    type="button"
                    className={`btn ${device === key ? 'btn-primary' : 'btn-light-cancel'}`}
                    aria-pressed={device === key}
                    onClick={() => onDeviceChange(key)}
                  >
                    <i className={`bi ${d.icon} me-1`} aria-hidden="true" />
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="canvas-viewport" ref={canvasRef} onClick={() => select(null)}>
              {/* Scaled with a transform (drag and drop measures it correctly; CSS zoom breaks drop positions). */}
              <div className="device-space" style={{ width: (layoutWidth + 12) * phoneFit.zoom, height: frameSize.height ? (frameSize.height + 12) * phoneFit.zoom : undefined }}>
              <div className="device-frame" ref={frameRef} style={{ width: layoutWidth + 12, transform: phoneFit.zoom < 1 ? `scale(${phoneFit.zoom})` : undefined, transformOrigin: 'top left' }} onClick={(e) => e.stopPropagation()}>
                {design.screen?.hideHeader ? (
                  <div className="device-header device-header-hidden" title="Title bar hidden (Screen settings)">
                    <span>{design.screen?.title || 'Untitled screen'} · title bar hidden</span>
                  </div>
                ) : (
                  <div className={`device-header ${appTheme.header.centerTitle ? 'is-centered' : ''}`} style={{ background: appTheme.header.background, color: appTheme.header.text }}>
                    <span>{design.screen?.title || 'Untitled screen'}</span>
                  </div>
                )}
                <div className="device-body device-body-styled" style={{ background: appTheme.colors.background, ...backgroundCss(design.screen?.background, resourceUrl), minHeight: phoneFit.bodyMinHeight }} onClick={() => select(null)}>
                  <CanvasDecoration background={design.screen?.background} />
                  {!readOnly && !(design.components || []).length && (
                    <div className="canvas-start" onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => setTemplatesOpen(true)}>
                        <i className="bi bi-grid-1x2 me-1" aria-hidden="true" />
                        Start from a template
                      </button>
                      <span className="small text-muted">or drag components below</span>
                    </div>
                  )}
                  <DropZone refLoc={ROOT_REF} list={design.components} root label="Drag components here to start designing" />
                </div>
              </div>
              </div>
            </div>
          </section>

          {inspectorOpen && <DesignerSidePanel className="designer-right" ariaLabel="Inspector" tabs={rightTabs} active={rightTab} onChange={onRightTab}>
            {rightTab === 'inspect' ? (
              <fieldset disabled={readOnly} className="m-0 p-0 border-0">
                <PropertyPanel />
              </fieldset>
            ) : (
              renderRight(rightTab)
            )}
          </DesignerSidePanel>}
        </div>
        <DragOverlay dropAnimation={null}>
          {dragLabel ? (
            <div className="drag-chip">
              <i className={`bi ${dragLabel.icon || 'bi-box'}`} aria-hidden="true" /> {dragLabel.label}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      <ConfirmDialog
        show={Boolean(pendingDelete)}
        title="Delete component"
        confirmLabel="Delete"
        onConfirm={actions.confirmRemove}
        onCancel={() => setPendingDelete(null)}
      >
        <strong>{pendingDelete?.name}</strong> is referenced by:
        <ul className="mt-2 mb-2">
          {pendingDelete?.refs.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        Those references will show as validation issues until you update them. You can undo this.
      </ConfirmDialog>
      <ScreenTemplateDialog
        show={templatesOpen}
        hasComponents={(design.components || []).length > 0}
        onCancel={() => setTemplatesOpen(false)}
        onApply={(key, options) => {
          actions.applyTemplate(key, options);
          setTemplatesOpen(false);
        }}
      />
    </DesignerContext.Provider>
  );
}
