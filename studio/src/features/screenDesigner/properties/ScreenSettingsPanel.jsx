import { useDesigner } from '../DesignerContext';
import { RowListEditor } from './ListEditors';
import ProjectResourcePicker from './ProjectResourcePicker';

const ROUTE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Shown when no component is selected: screen title, route, initial flag and parameters (FR-SET-001). */
export default function ScreenSettingsPanel() {
  const ctx = useDesigner();
  const screen = ctx.design.screen || {};
  const set = (key, value) => ctx.actions.setScreen(key, value);
  // Screen background (Increment 77): empty settings are removed so the design stays clean.
  const bg = screen.background || {};
  const setBg = (patch) => {
    const next = Object.fromEntries(Object.entries({ ...bg, ...patch }).filter(([, v]) => v !== undefined && v !== ''));
    if (!next.gradientTo) delete next.gradientDirection;
    else if (!next.color) next.color = '#f3f6fb'; // a gradient starts from the background colour
    if (!next.image) {
      delete next.imageMode;
      delete next.imageOpacity;
    }
    if (!next.decoration) {
      delete next.decorationColor;
      delete next.decorationColor2;
    }
    set('background', Object.keys(next).length ? next : undefined);
  };
  const routeInvalid = screen.routeName !== undefined && !ROUTE.test(screen.routeName || '');
  const count = ctx.allNodes.length;

  return (
    <div className="prop-panel">
      <div className="prop-head">
        <i className="bi bi-phone" aria-hidden="true" />
        <div>
          <div className="fw-semibold">Screen</div>
          <div className="small text-muted">
            {count} component{count === 1 ? '' : 's'} · select one to edit it
          </div>
        </div>
      </div>
      <div className="prop-body">
        <fieldset className="prop-group">
          <legend>Screen settings</legend>
          <div className="prop-row">
            <label htmlFor="screen-title">
              Title<span className="required-mark">*</span>
            </label>
            <div className="prop-control">
              <input
                id="screen-title"
                className="form-control form-control-sm"
                value={screen.title || ''}
                maxLength={100}
                onChange={(e) => set('title', e.target.value)}
              />
            </div>
          </div>
          <div className="prop-row">
            <label htmlFor="screen-route">
              Route name<span className="required-mark">*</span>
            </label>
            <div className="prop-control">
              <input
                id="screen-route"
                className={`form-control form-control-sm ${routeInvalid ? 'is-invalid' : ''}`}
                value={screen.routeName || ''}
                maxLength={60}
                onChange={(e) => set('routeName', e.target.value.toLowerCase())}
              />
              {routeInvalid && <div className="invalid-feedback d-block">{'Lowercase words joined by hyphens, e.g. "work-orders".'}</div>}
            </div>
          </div>
          <div className="prop-row">
            <label htmlFor="screen-initial">Initial screen</label>
            <div className="prop-control">
              <div className="form-check form-switch m-0">
                <input
                  id="screen-initial"
                  className="form-check-input"
                  type="checkbox"
                  role="switch"
                  checked={Boolean(screen.isInitial)}
                  onChange={(e) => set('isInitial', e.target.checked)}
                />
              </div>
            </div>
          </div>
          <div className="prop-row">
            <label htmlFor="screen-location" title="Used when Project > Settings > Location & Tracking is set to Selected screens.">
              Requires location
            </label>
            <div className="prop-control d-flex flex-column align-items-start">
              <div className="form-check form-switch m-0">
                <input
                  id="screen-location"
                  className="form-check-input"
                  type="checkbox"
                  role="switch"
                  aria-describedby="screen-location-help"
                  checked={screen.requiresLocation === true}
                  onChange={(e) => set('requiresLocation', e.target.checked ? true : undefined)}
                />
              </div>
              <div id="screen-location-help" className="form-text">
                When the project&apos;s Location requirement is &quot;Selected screens&quot;, this screen asks for location (and the approved area, if a geofence is set) before it can be used.
              </div>
            </div>
          </div>
        </fieldset>
        <fieldset className="prop-group">
          <legend>Appearance</legend>
          <div className="prop-row">
            <label htmlFor="screen-hide-header">Hide title bar</label>
            <div className="prop-control d-flex flex-column align-items-start">
              <div className="form-check form-switch m-0">
                <input
                  id="screen-hide-header"
                  className="form-check-input"
                  type="checkbox"
                  role="switch"
                  checked={screen.hideHeader === true}
                  onChange={(e) => set('hideHeader', e.target.checked ? true : undefined)}
                />
              </div>
              <div className="form-text">For login and welcome screens. The content starts below the phone&apos;s status bar.</div>
            </div>
          </div>
          {[
            ['color', 'Background colour'],
            ['gradientTo', 'Gradient to'],
          ].map(([key, label]) => (
            <div className="prop-row" key={key}>
              <label htmlFor={`screen-bg-${key}`}>{label}</label>
              <div className="prop-control d-flex gap-1 align-items-center">
                <input
                  id={`screen-bg-${key}`}
                  type="color"
                  className="form-control form-control-sm form-control-color"
                  value={bg[key] || (key === 'color' ? '#f3f6fb' : '#ffffff')}
                  onChange={(e) => setBg({ [key]: e.target.value })}
                />
                {bg[key] ? (
                  <button type="button" className="btn btn-sm btn-link p-0" onClick={() => setBg({ [key]: undefined })}>
                    Clear
                  </button>
                ) : (
                  <span className="small text-muted">{key === 'color' ? 'Default' : 'None'}</span>
                )}
              </div>
            </div>
          ))}
          {bg.gradientTo && (
            <div className="prop-row">
              <label htmlFor="screen-bg-dir">Gradient direction</label>
              <div className="prop-control">
                <select id="screen-bg-dir" className="form-select form-select-sm" value={bg.gradientDirection || 'vertical'} onChange={(e) => setBg({ gradientDirection: e.target.value })}>
                  <option value="vertical">Top to bottom</option>
                  <option value="horizontal">Left to right</option>
                  <option value="diagonal">Diagonal</option>
                </select>
              </div>
            </div>
          )}
          <div className="prop-row">
            <label htmlFor="screen-bg-deco">Decoration</label>
            <div className="prop-control">
              <select id="screen-bg-deco" className="form-select form-select-sm" value={bg.decoration || 'none'} onChange={(e) => setBg({ decoration: e.target.value === 'none' ? undefined : e.target.value })}>
                <option value="none">None</option>
                <option value="circlesTop">Circles at the top</option>
                <option value="circlesBottom">Circles at the bottom</option>
                <option value="waveTop">Wave at the top</option>
              </select>
            </div>
          </div>
          {bg.decoration && (
            <div className="prop-row">
              <label htmlFor="screen-bg-deco1">Decoration colours</label>
              <div className="prop-control d-flex gap-1">
                <input id="screen-bg-deco1" type="color" aria-label="Decoration colour 1" className="form-control form-control-sm form-control-color" value={bg.decorationColor || '#64b5f6'} onChange={(e) => setBg({ decorationColor: e.target.value })} />
                <input id="screen-bg-deco2" type="color" aria-label="Decoration colour 2" className="form-control form-control-sm form-control-color" value={bg.decorationColor2 || '#7479ff'} onChange={(e) => setBg({ decorationColor2: e.target.value })} />
              </div>
            </div>
          )}
          <div className="prop-row">
            <label htmlFor="screen-bg-image">Background image</label>
            <div className="prop-control">
              <div id="screen-bg-image">
                <ProjectResourcePicker value={bg.image} onSelect={(image) => setBg({ image })} label="Background image" categories={['background', 'image', 'logo']} />
              </div>
            </div>
          </div>
          {bg.image && (
            <div className="prop-row">
              <label htmlFor="screen-bg-mode">Image fit</label>
              <div className="prop-control d-flex gap-1">
                <select id="screen-bg-mode" className="form-select form-select-sm" value={bg.imageMode || 'cover'} onChange={(e) => setBg({ imageMode: e.target.value })}>
                  <option value="cover">Fill (crop)</option>
                  <option value="contain">Fit (whole image)</option>
                  <option value="stretch">Stretch</option>
                </select>
                <select aria-label="Image opacity" className="form-select form-select-sm" value={bg.imageOpacity ?? 1} onChange={(e) => setBg({ imageOpacity: Number(e.target.value) })}>
                  {[1, 0.8, 0.6, 0.4, 0.2].map((o) => (
                    <option key={o} value={o}>
                      {Math.round(o * 100)}%
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </fieldset>
        <fieldset className="prop-group">
          <legend>API progress loader</legend>
          <div className="prop-row"><label htmlFor="loader-message">Message</label><div className="prop-control"><input id="loader-message" className="form-control form-control-sm" maxLength={100} value={screen.loaderConfig?.message ?? 'Loading data...'} onChange={(e) => set('loaderConfig', { ...screen.loaderConfig, message: e.target.value })} /></div></div>
          <div className="prop-row"><label htmlFor="loader-size">Spinner size</label><div className="prop-control"><select id="loader-size" className="form-select form-select-sm" value={screen.loaderConfig?.size || 'large'} onChange={(e) => set('loaderConfig', { ...screen.loaderConfig, size: e.target.value })}><option value="small">Small</option><option value="large">Large</option></select></div></div>
          <div className="prop-row"><label htmlFor="loader-blocking">Block interaction</label><div className="prop-control"><input id="loader-blocking" type="checkbox" className="form-check-input" checked={screen.loaderConfig?.blocking !== false} onChange={(e) => set('loaderConfig', { ...screen.loaderConfig, blocking: e.target.checked })} /></div></div>
          <div className="prop-row"><label htmlFor="loader-cancel">Show cancel button</label><div className="prop-control"><input id="loader-cancel" type="checkbox" className="form-check-input" checked={screen.loaderConfig?.showCancel === true} onChange={(e) => set('loaderConfig', { ...screen.loaderConfig, showCancel: e.target.checked })} /></div></div>
          <div className="prop-row"><label htmlFor="loader-timeout">Request timeout (seconds)</label><div className="prop-control"><input id="loader-timeout" type="number" className="form-control form-control-sm" min="1" max="120" value={screen.loaderConfig?.timeoutSeconds ?? 35} onChange={(e) => set('loaderConfig', { ...screen.loaderConfig, timeoutSeconds: Math.max(1, Math.min(120, Number(e.target.value) || 35)) })} /></div></div>
        </fieldset>
        <fieldset className="prop-group">
          <legend>Parameters</legend>
          <RowListEditor
            idPrefix="screen-param"
            rows={screen.parameters || []}
            fields={[
              { key: 'name', label: 'Name', placeholder: 'orderId', width: 1.4 },
              { key: 'type', label: 'Type', type: 'select', options: ['string', 'number', 'boolean'], required: true },
              { key: 'required', label: 'Required', type: 'checkbox' },
            ]}
            addLabel="Add parameter"
            maxRows={10}
            makeRow={(list) => ({ name: `param${list.length + 1}`, type: 'string', required: false })}
            onChange={(next) => set('parameters', next)}
          />
        </fieldset>
        <p className="designer-hint">
          {(ctx.design.dataSources || []).length} data source(s), {(ctx.design.workflows || []).length} action(s) on this screen. Data sources are edited in the
          Data tab and actions in the Actions view.
        </p>
      </div>
    </div>
  );
}
