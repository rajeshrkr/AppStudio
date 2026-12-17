import { useEffect, useState } from 'react';
import ConfirmDialog from '../../../shared/components/feedback/ConfirmDialog';
import { componentService } from '../../components/componentService';
import { SCREEN_TEMPLATES, templateTypes } from '../model/screenTemplates';

const ADAPTERS = { TextInput: 'TextBox', Label: 'DisplayField' };

/** Small wireframe of each template, so the pattern is recognisable at a glance. */
const SKETCH = {
  login: ['dot', 'h1', 'cap', 'box', 'in', 'in', 'btn', 'end', 'link'],
  dashboard: ['h2', 'cap', 'kpi', 'kpi', 'h3', 'row', 'row', 'row'],
  list: ['h2', 'search', 'lcard', 'lcard', 'lcard'],
  detail: ['box', 'h2', 'badge', 'end', 'box', 'kv', 'kv', 'kv', 'end', 'btn', 'btn2'],
  form: ['h2', 'cap', 'box', 'in', 'in', 'in', 'area', 'end', 'btn'],
  wizard: ['steps', 'in', 'in', 'in', 'btnrow'],
  profile: ['avatar', 'h2c', 'capc', 'box', 'kv', 'kv', 'end', 'btnd'],
  success: ['gap', 'check', 'h2c', 'capc', 'gap', 'btn', 'btn2'],
};

function Sketch({ keyName }) {
  const parts = [];
  let inBox = null;
  (SKETCH[keyName] || []).forEach((p, i) => {
    if (p === 'box') inBox = [];
    else if (p === 'end') {
      parts.push(
        <div key={i} className="tpl-box">
          {inBox}
        </div>,
      );
      inBox = null;
    } else (inBox || parts).push(<span key={i} className={`tpl-${p}`} />);
  });
  return (
    <div className="tpl-sketch" aria-hidden="true">
      {parts}
    </div>
  );
}

/**
 * Screen templates: pick a professional starting layout. Components come from the project's published master
 * components; templates that need an unpublished type say which.
 */
export default function ScreenTemplateDialog({ show, hasComponents, onApply, onCancel }) {
  const [masters, setMasters] = useState(null);
  const [chosen, setChosen] = useState('dashboard');
  const [replace, setReplace] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!show) return;
    setError('');
    setReplace(false);
    componentService
      .list()
      .then((r) => {
        const map = {};
        (r.items || [])
          .filter((c) => c.PublishStatus === 'Published' && c.SourceType !== 'ThirdParty')
          .forEach((c) => {
            const type = ADAPTERS[c.AdapterKey] || c.AdapterKey;
            if (!map[type]) map[type] = Number(c.ComponentID);
          });
        setMasters(map);
      })
      .catch((e) => {
        setMasters({});
        setError(e.message || 'Could not load the published components.');
      });
  }, [show]);

  const missingFor = (key) => (masters ? templateTypes(key).filter((t) => !masters[t]) : []);
  const missing = missingFor(chosen);
  const tpl = SCREEN_TEMPLATES.find((t) => t.key === chosen);

  const apply = () => {
    if (!masters || missing.length) return;
    try {
      onApply(chosen, { masters, replace: hasComponents && replace });
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <ConfirmDialog
      show={show}
      variant="primary"
      title="Start from a template"
      confirmLabel={hasComponents && !replace ? `Add ${tpl?.label || ''} below` : `Use ${tpl?.label || 'template'}`}
      busy={!masters}
      onConfirm={apply}
      onCancel={onCancel}
    >
      <p className="small text-muted mb-2">
        Ready-made layouts on the design scale (spacing, font sizes, one main action, empty-list messages). Change texts, bind data and add actions afterwards.
      </p>
      <div className="tpl-grid" role="radiogroup" aria-label="Screen templates">
        {SCREEN_TEMPLATES.map((t) => {
          const miss = missingFor(t.key);
          return (
            <button
              key={t.key}
              type="button"
              role="radio"
              aria-checked={chosen === t.key}
              className={`tpl-card ${chosen === t.key ? 'is-chosen' : ''} ${miss.length ? 'is-missing' : ''}`}
              onClick={() => setChosen(t.key)}
              title={miss.length ? `Needs: ${miss.join(', ')}` : t.description}
            >
              <Sketch keyName={t.key} />
              <span className="tpl-name">
                <i className={`bi ${t.icon} me-1`} aria-hidden="true" />
                {t.label}
              </span>
              <span className="tpl-desc">{t.description}</span>
            </button>
          );
        })}
      </div>
      {missing.length > 0 && (
        <div className="alert alert-warning py-1 px-2 small mt-2 mb-0" role="alert">
          Not published as master components: {missing.join(', ')}. Ask the Admin to publish them.
        </div>
      )}
      {hasComponents && (
        <div className="form-check mt-2">
          <input id="tpl-replace" className="form-check-input" type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
          <label className="form-check-label small" htmlFor="tpl-replace">
            Replace the components on this screen (Undo brings them back)
          </label>
        </div>
      )}
      {error && <div className="text-danger small mt-2">{error}</div>}
    </ConfirmDialog>
  );
}
