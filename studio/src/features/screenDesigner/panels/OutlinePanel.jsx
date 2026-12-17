import { useDesigner } from '../DesignerContext';
import { getDef, slotNamesFor } from '../model/catalogModel';

function slotLabel(node, slot) {
  if (node.type === 'Columns') return `Column ${slot.replace('col', '')}`;
  if (node.type === 'Tabs') return (node.props?.tabs || []).find((t) => t.id === slot)?.title || slot;
  if (node.type === 'StepWizard') return (node.props?.steps || []).find((t) => t.id === slot)?.title || slot;
  return slot;
}

function OutlineList({ list, depth }) {
  return (list || []).map((node) => <OutlineItem key={node.id} node={node} depth={depth} />);
}

function OutlineItem({ node, depth }) {
  const ctx = useDesigner();
  const def = getDef(node.type);
  const selected = ctx.selectedId === node.id;
  return (
    <>
      <li>
        <button
          type="button"
          className={`outline-row ${selected ? 'active' : ''} ${node.common?.visible === false ? 'muted' : ''}`}
          style={{ paddingLeft: 8 + depth * 14 }}
          onClick={() => ctx.select(node.id)}
          aria-current={selected ? 'true' : undefined}
          data-outline={node.name}
        >
          <i className={`bi ${def?.icon || 'bi-box'}`} aria-hidden="true" />
          <span className="outline-name">{node.name}</span>
          <span className="outline-type">{def?.label || node.type}</span>
        </button>
      </li>
      {def?.container === 'children' && <OutlineList list={node.children} depth={depth + 1} />}
      {def?.container === 'slots' &&
        slotNamesFor(node).map((slot) => (
          <li key={slot}>
            <div className="outline-slot" style={{ paddingLeft: 8 + (depth + 1) * 14 }}>
              {slotLabel(node, slot)}
            </div>
            <ul className="outline-list">
              <OutlineList list={node.slots?.[slot]} depth={depth + 2} />
            </ul>
          </li>
        ))}
    </>
  );
}

/** Component tree. Select here and use the toolbar or Alt+↑/↓ to reorder precisely. */
export default function OutlinePanel() {
  const ctx = useDesigner();
  const sel = ctx.selectedId;
  const components = ctx.design.components || [];
  return (
    <div className="outline">
      <div className="outline-actions">
        <button type="button" className="btn btn-sm btn-light-cancel" disabled={!sel} onClick={() => ctx.actions.nudge(sel, -1)} title="Move up (Alt+↑)">
          <i className="bi bi-arrow-up" />
        </button>
        <button type="button" className="btn btn-sm btn-light-cancel" disabled={!sel} onClick={() => ctx.actions.nudge(sel, 1)} title="Move down (Alt+↓)">
          <i className="bi bi-arrow-down" />
        </button>
        <button type="button" className="btn btn-sm btn-light-cancel" disabled={!sel} onClick={() => ctx.actions.duplicate(sel)} title="Duplicate (Ctrl+D)">
          <i className="bi bi-copy" />
        </button>
        <button type="button" className="btn btn-sm btn-light-cancel text-danger" disabled={!sel} onClick={() => ctx.actions.remove(sel)} title="Delete (Del)">
          <i className="bi bi-trash" />
        </button>
      </div>
      {components.length === 0 ? (
        <p className="designer-hint p-3">The screen is empty. Drag a component from the Components tab.</p>
      ) : (
        <ul className="outline-list" aria-label="Component tree">
          <OutlineList list={components} depth={0} />
        </ul>
      )}
    </div>
  );
}
