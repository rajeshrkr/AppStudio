import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { projectService } from '../../projects/projectService';

let namesPromise = null;
/** All Bootstrap icon names (loaded once, lazily). */
function loadNames() {
  if (!namesPromise) namesPromise = import('bootstrap-icons/font/bootstrap-icons.json').then((m) => Object.keys(m.default || m).sort());
  return namesPromise;
}

const MAX_SHOWN = 72;

/**
 * Icon property editor (CR-002): search the Bootstrap icon set (the same icons generated apps draw as SVG)
 * and pick one; the chosen name is stored without the "bi-" prefix.
 */
export default function IconPicker({ id, value, onChange, allowEmpty = false }) {
  const { projectId } = useParams();
  const [names, setNames] = useState([]);
  const [projectIcons, setProjectIcons] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const box = useRef(null);

  useEffect(() => {
    let alive = true;
    loadNames().then((list) => alive && setNames(list));
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    let alive = true;
    setProjectIcons([]);
    setLoadError('');
    if (!projectId) return () => { alive = false; };
    projectService.listIcons(projectId)
      .then((data) => { if (alive) setProjectIcons((data.items || []).filter((item) => item.sourceLibrary === 'bootstrap')); })
      .catch(() => { if (alive) setLoadError('Project icons unavailable. Master icons remain available.'); });
    return () => { alive = false; };
  }, [projectId]);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (box.current && !box.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const q = query.trim().toLowerCase();
  const matches = useMemo(() => (q ? names.filter((n) => n.includes(q)) : names).slice(0, MAX_SHOWN), [names, q]);
  const projectMatches = useMemo(() => projectIcons.filter((item) => !q || item.iconName.includes(q) || item.sourceIconName.includes(q)).slice(0, MAX_SHOWN), [projectIcons, q]);
  const known = !value || names.length === 0 || names.includes(String(value).replace(/^bi-/, ''));

  const choose = (name) => {
    onChange(name);
    setOpen(false);
    setQuery('');
  };

  return (
    <div className="icon-picker" ref={box}>
      <div className="input-group input-group-sm">
        <span className="input-group-text icon-picker-preview" aria-hidden="true">
          {value ? <i className={`bi bi-${String(value).replace(/^bi-/, '')}`} /> : <i className="bi bi-dash" />}
        </span>
        <button
          id={id}
          type="button"
          className={`form-control text-start ${known ? '' : 'is-invalid'}`}
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          {value || <span className="text-muted">Choose icon…</span>}
        </button>
        {allowEmpty && value ? (
          <button type="button" className="btn btn-light-cancel" title="No icon" aria-label="Remove icon" onClick={() => onChange(undefined)}>
            <i className="bi bi-x-lg" />
          </button>
        ) : null}
      </div>
      {!known && <div className="invalid-feedback d-block">Not a Bootstrap icon name.</div>}
      {open && (
        <div className="icon-picker-pop">
          <input
            className="form-control form-control-sm mb-2"
            placeholder={`Search ${names.length.toLocaleString()} icons (e.g. truck, person, check)`}
            aria-label="Search icons"
            value={query}
            autoFocus
            onChange={(e) => setQuery(e.target.value)}
          />
          {loadError && <div className="small text-warning mb-1">{loadError}</div>}
          {projectMatches.length > 0 && <>
            <div className="small fw-semibold mb-1">Current project icons</div>
            <div className="icon-grid" role="listbox" aria-label="Project icons">
              {projectMatches.map((item) => <button type="button" key={item.id} role="option" aria-selected={item.sourceIconName === value}
                title={`${item.iconName} (${item.sourceIconName})`} aria-label={item.iconName}
                className={`icon-cell ${item.sourceIconName === value ? 'active' : ''}`}
                onClick={() => choose(item.sourceIconName)}>
                <i className={`bi bi-${item.sourceIconName}`} aria-hidden="true" />
                <span className="d-block small text-truncate" style={{ maxWidth: 80 }}>{item.iconName}</span>
              </button>)}
            </div>
          </>}
          <div className="small fw-semibold mt-2 mb-1">Master icons</div>
          <div className="icon-grid" role="listbox" aria-label="Icons">
            {matches.map((n) => (
              <button
                type="button"
                key={n}
                role="option"
                aria-selected={n === value}
                title={n}
                aria-label={n}
                className={`icon-cell ${n === value ? 'active' : ''}`}
                onClick={() => choose(n)}
              >
                <i className={`bi bi-${n}`} aria-hidden="true" />
              </button>
            ))}
            {names.length > 0 && matches.length === 0 && <div className="small text-muted p-2">No icons match.</div>}
          </div>
          {q && <div className="small text-muted mt-1">Showing up to {MAX_SHOWN} matches.</div>}
        </div>
      )}
    </div>
  );
}
