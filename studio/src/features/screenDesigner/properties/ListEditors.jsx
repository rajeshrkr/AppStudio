/**
 * Reusable row-list editors used by the generic PropertyEditor:
 * options/items, grid columns, row actions and tabs. Each edits a plain array and reports the new array.
 */

function RowButtons({ index, count, onMove, onRemove, removeDisabled }) {
  return (
    <span className="row-btns">
      <button type="button" title="Move up" disabled={index === 0} onClick={() => onMove(index, -1)}>
        <i className="bi bi-chevron-up" />
      </button>
      <button type="button" title="Move down" disabled={index === count - 1} onClick={() => onMove(index, 1)}>
        <i className="bi bi-chevron-down" />
      </button>
      <button type="button" title="Remove" className="danger" disabled={removeDisabled} onClick={() => onRemove(index)}>
        <i className="bi bi-x-lg" />
      </button>
    </span>
  );
}

const move = (list, index, delta) => {
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(index + delta, 0, item);
  return next;
};

/**
 * Generic table editor. fields: [{ key, label, type: 'text'|'number'|'select', options, width }].
 */
export function RowListEditor({ rows, fields, onChange, addLabel, makeRow, minRows = 0, maxRows = 500, idPrefix }) {
  const list = Array.isArray(rows) ? rows : [];
  const update = (i, key, value) => onChange(list.map((r, j) => (j === i ? { ...r, [key]: value } : r)));
  return (
    <div className="row-list">
      {list.length > 0 && (
        <div className="row-list-head">
          {fields.map((f) => (
            <span key={f.key} style={{ flex: f.width || 1 }}>
              {f.label}
            </span>
          ))}
          <span className="row-btns-head" />
        </div>
      )}
      {list.map((row, i) => (
        <div className="row-list-row" key={`${idPrefix}-${i}`}>
          {fields.map((f) => (
            <span key={f.key} style={{ flex: f.width || 1 }}>
              {f.type === 'select' ? (
                <select
                  className="form-select form-select-sm"
                  value={row[f.key] ?? ''}
                  onChange={(e) => update(i, f.key, e.target.value || undefined)}
                  aria-label={`${f.label} ${i + 1}`}
                >
                  {!f.required && <option value="">—</option>}
                  {f.options.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  className="form-control form-control-sm"
                  type={f.type === 'number' ? 'number' : 'text'}
                  value={row[f.key] ?? ''}
                  placeholder={f.placeholder}
                  onChange={(e) => {
                    const raw = e.target.value;
                    update(i, f.key, f.type === 'number' ? (raw === '' ? undefined : Number(raw)) : raw);
                  }}
                  aria-label={`${f.label} ${i + 1}`}
                />
              )}
            </span>
          ))}
          <RowButtons
            index={i}
            count={list.length}
            onMove={(j, d) => onChange(move(list, j, d))}
            onRemove={(j) => onChange(list.filter((_, k) => k !== j))}
            removeDisabled={list.length <= minRows}
          />
        </div>
      ))}
      <button
        type="button"
        className="btn btn-sm btn-outline-primary mt-1"
        disabled={list.length >= maxRows}
        onClick={() => onChange([...list, makeRow(list)])}
      >
        <i className="bi bi-plus-lg me-1" aria-hidden="true" />
        {addLabel}
      </button>
    </div>
  );
}

const slug = (text) =>
  String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 20) || 'tab';

export function OptionsEditor({ value, onChange, withParent, nodeId }) {
  const items = value && Array.isArray(value.items) ? value.items : [];
  const fields = [
    { key: 'value', label: 'Value', placeholder: 'value' },
    { key: 'label', label: 'Label', placeholder: 'Label', width: 1.4 },
    ...(withParent ? [{ key: 'parentValue', label: 'Parent value', placeholder: 'parent' }] : []),
  ];
  return (
    <RowListEditor
      idPrefix={`${nodeId}-opt`}
      rows={items}
      fields={fields}
      addLabel="Add option"
      makeRow={(list) => ({ value: String(list.length + 1), label: `Option ${list.length + 1}`, ...(withParent ? { parentValue: '' } : {}) })}
      onChange={(next) => onChange({ source: 'static', items: next })}
    />
  );
}

export function ColumnsEditor({ value, onChange, nodeId }) {
  return (
    <RowListEditor
      idPrefix={`${nodeId}-col`}
      rows={value}
      minRows={1}
      fields={[
        { key: 'field', label: 'Field', placeholder: 'field' },
        { key: 'header', label: 'Header', placeholder: 'Header' },
        { key: 'type', label: 'Type', type: 'select', options: ['text', 'number', 'date', 'currency', 'boolean'] },
        { key: 'width', label: 'Width', type: 'number', width: 0.7 },
      ]}
      addLabel="Add column"
      makeRow={(list) => ({ field: `field${list.length + 1}`, header: `Column ${list.length + 1}`, type: 'text', width: 120 })}
      onChange={onChange}
    />
  );
}

export function RowActionsEditor({ value, onChange, nodeId }) {
  return (
    <RowListEditor
      idPrefix={`${nodeId}-act`}
      rows={value}
      fields={[
        { key: 'key', label: 'Key', placeholder: 'open' },
        { key: 'label', label: 'Label', placeholder: 'Open' },
      ]}
      addLabel="Add row action"
      maxRows={4}
      makeRow={(list) => ({ key: `action${list.length + 1}`, label: `Action ${list.length + 1}` })}
      onChange={onChange}
    />
  );
}

/** Tabs: titles are editable; ids are generated once from the title and never change (slots follow ids). */
export function TabsEditor({ value, onChange, nodeId }) {
  const tabs = Array.isArray(value) ? value : [];
  return (
    <RowListEditor
      idPrefix={`${nodeId}-tab`}
      rows={tabs}
      minRows={1}
      maxRows={8}
      fields={[{ key: 'title', label: 'Tab title', placeholder: 'Title', width: 2 }]}
      addLabel="Add tab"
      makeRow={(list) => {
        const taken = new Set(list.map((t) => t.id));
        const base = `tab_${slug(`tab${list.length + 1}`)}`;
        let id = base;
        for (let n = 2; taken.has(id); n += 1) id = `${base}${n}`;
        return { id, title: `Tab ${list.length + 1}` };
      }}
      onChange={onChange}
    />
  );
}

/** Step Wizard steps: [{ id: 'step_…', title }]. Each step is a drop area on the canvas. */
export function StepsEditor({ value, onChange, nodeId }) {
  const steps = Array.isArray(value) ? value : [];
  return (
    <RowListEditor
      idPrefix={`${nodeId}-step`}
      rows={steps}
      minRows={1}
      maxRows={10}
      fields={[{ key: 'title', label: 'Step title', placeholder: 'Title', width: 2 }]}
      addLabel="Add step"
      makeRow={(list) => {
        const taken = new Set(list.map((t) => t.id));
        const base = `step_${slug(`step${list.length + 1}`)}`;
        let id = base;
        for (let n = 2; taken.has(id); n += 1) id = `${base}${n}`;
        return { id, title: `Step ${list.length + 1}` };
      }}
      onChange={onChange}
    />
  );
}
