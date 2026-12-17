import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useProjectAssets } from '../../../shared/theme/useProjectAssets';
import { RESOURCE_PREFIX } from '@app-template/shared/resourceRefs';

const LABELS = { icon: 'Icon', logo: 'Logo', image: 'Image', background: 'Background', fallback: 'Placeholder' };

/**
 * Picture of a component or a screen, chosen from the project's assets (Project Resources). The design keeps the
 * asset's key ("resource:home_banner"); the app packages the WebP file. Developers only choose: the Project Manager
 * uploads and replaces assets (Data > Assets).
 * value: current value; onSelect(value | undefined); categories: which asset categories fit (empty = all).
 */
export default function ProjectResourcePicker({ value, onSelect, categories = [], label = 'Picture' }) {
  const { projectId } = useParams();
  const assets = useProjectAssets(projectId);
  const [open, setOpen] = useState(false);
  const key = typeof value === 'string' && value.startsWith(RESOURCE_PREFIX) ? value.slice(RESOURCE_PREFIX.length) : null;
  const legacy = typeof value === 'string' && value && !key;
  const chosen = key ? assets.items.find((x) => x.ResourceKey === key) : null;
  const fits = assets.items.filter((x) => x.ResourceKey && x.converted !== false && (!categories.length || categories.includes(x.Category)));
  return (
    <div className="asset-picker">
      <div className="d-flex align-items-center gap-2">
        <div className="asset-picker-thumb">{key && assets.urls[key] ? <img src={assets.urls[key]} alt="" /> : <i className="bi bi-image" aria-hidden="true" />}</div>
        <div className="min-w-0 flex-grow-1 small">
          {key ? (
            chosen ? (
              <>
                <div className="fw-semibold text-truncate">{chosen.ResourceName}</div>
                <div className="text-muted text-mono text-truncate">{key}</div>
              </>
            ) : (
              <div className="text-danger">Asset &quot;{key}&quot; is not in Project Resources</div>
            )
          ) : legacy ? (
            <div className="text-warning-emphasis">Older picture (address or embedded). Choose it from Project Resources.</div>
          ) : (
            <div className="text-muted">No picture</div>
          )}
        </div>
        <button type="button" className="btn btn-sm btn-outline-primary" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? 'Close' : 'Choose'}
        </button>
        {value ? (
          <button type="button" className="btn btn-sm btn-link p-0" onClick={() => onSelect(undefined)}>
            Clear
          </button>
        ) : null}
      </div>
      {open && (
        <div className="asset-picker-grid mt-2" role="listbox" aria-label={`${label} from Project Resources`}>
          {assets.loading && <div className="text-muted small">Loading assets…</div>}
          {assets.error && <div className="text-danger small">{assets.error}</div>}
          {!assets.loading && !fits.length && (
            <div className="text-muted small">
              No {categories.length ? categories.map((c) => LABELS[c] || c).join(' / ').toLowerCase() : ''} assets yet. The Project Manager uploads them in Data &gt; Assets.
            </div>
          )}
          {fits.map((x) => (
            <button
              type="button"
              key={x.ResourceID}
              role="option"
              aria-selected={x.ResourceKey === key}
              className={`asset-picker-item ${x.ResourceKey === key ? 'is-selected' : ''}`}
              title={`${x.ResourceName} (${x.ResourceKey}) · ${x.Width} x ${x.Height}`}
              onClick={() => {
                onSelect(`${RESOURCE_PREFIX}${x.ResourceKey}`);
                setOpen(false);
              }}
            >
              <span className="asset-picker-item-img">{assets.urls[x.ResourceKey] ? <img src={assets.urls[x.ResourceKey]} alt="" /> : <i className="bi bi-image" aria-hidden="true" />}</span>
              <span className="asset-picker-item-name text-truncate">{x.ResourceName}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
