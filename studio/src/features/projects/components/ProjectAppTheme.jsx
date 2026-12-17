import { useEffect, useMemo, useState } from 'react';
import { http } from '../../../shared/api/httpClient';
import { appThemeErrors, buildTheme, normalizeAppTheme, THEME_PRESETS } from '@app-template/services/appTheme';
import { rememberPreviewTheme } from '../../../shared/theme/usePreviewTheme';

const COLOR_FIELDS = [
  ['primary', 'Primary', 'Buttons, title bar, links, selected items'],
  ['secondary', 'Secondary', 'Second buttons and accents'],
  ['background', 'Screen background', ''],
  ['surface', 'Cards & inputs', ''],
  ['heading', 'Headings & labels', ''],
  ['text', 'Text', ''],
  ['muted', 'Hints & placeholders', ''],
  ['border', 'Borders', ''],
  ['success', 'Success', ''],
  ['warning', 'Warning', ''],
  ['danger', 'Error / danger', ''],
];
const CHOICES = {
  fontSize: [
    ['small', 'Small'],
    ['normal', 'Normal'],
    ['large', 'Large'],
    ['xlarge', 'Extra large'],
  ],
  density: [
    ['compact', 'Compact'],
    ['comfortable', 'Comfortable'],
    ['spacious', 'Spacious'],
  ],
  buttonShape: [
    ['rounded', 'Rounded'],
    ['pill', 'Pill'],
    ['square', 'Square'],
  ],
  buttonStyle: [
    ['filled', 'Filled'],
    ['outline', 'Outline'],
  ],
  inputStyle: [
    ['outlined', 'Outlined'],
    ['filled', 'Filled'],
    ['underline', 'Underline'],
  ],
  headerStyle: [
    ['primary', 'Primary colour'],
    ['surface', 'White / surface'],
  ],
};

/** Sample phone drawn from the theme tokens (same tokens the app components use). */
function ThemeSample({ tokens, title }) {
  const c = tokens.colors;
  const sp = tokens.spacing;
  const f = (n) => `${Math.round(n * tokens.fontScale)}px`;
  const input =
    tokens.input.style === 'underline'
      ? { border: 0, borderBottom: `1px solid ${c.border}`, borderRadius: 0, background: 'transparent' }
      : tokens.input.style === 'filled'
        ? { border: '1px solid transparent', background: c.primarySoft, borderRadius: tokens.input.radius }
        : { border: `1px solid ${c.border}`, background: c.surface, borderRadius: tokens.input.radius };
  const outline = tokens.button.style === 'outline';
  return (
    <div className="theme-sample" style={{ background: c.background, color: c.text }} aria-label="Theme sample">
      <div className="theme-sample-header" style={{ background: tokens.header.background, color: tokens.header.text, justifyContent: tokens.header.centerTitle ? 'center' : 'flex-start' }}>
        {title || 'My App'}
      </div>
      <div style={{ padding: sp.md, display: 'flex', flexDirection: 'column', gap: sp.sm }}>
        <div style={{ fontSize: f(22), fontWeight: 700, color: c.heading }}>Welcome back</div>
        <div style={{ fontSize: f(14), color: c.muted }}>Sign in to continue</div>
        <label style={{ fontSize: f(13), fontWeight: 600, color: c.heading, marginTop: sp.xs }}>
          Employee code
          <div style={{ ...input, padding: `${sp.sm}px ${sp.md}px`, fontSize: f(15), color: c.muted, marginTop: 4 }}>E1001</div>
        </label>
        <div style={{ background: c.surface, border: `1px solid ${c.border}`, borderRadius: tokens.radius, padding: sp.md }}>
          <div style={{ fontSize: f(15), fontWeight: 600, color: c.heading }}>Order #1021</div>
          <div style={{ fontSize: f(13), color: c.text }}>2 items · Delivered</div>
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            <span className="theme-sample-badge" style={{ background: c.success, color: '#fff' }}>Approved</span>
            <span className="theme-sample-badge" style={{ background: c.warning, color: '#fff' }}>Pending</span>
            <span className="theme-sample-badge" style={{ background: c.danger, color: '#fff' }}>Rejected</span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: sp.sm, marginTop: sp.xs }}>
          <span
            className="theme-sample-button"
            style={{
              borderRadius: tokens.button.radius,
              border: `1px solid ${c.primary}`,
              background: outline ? 'transparent' : c.primary,
              color: outline ? c.primary : c.onPrimary,
              fontSize: f(15),
              padding: `${sp.sm + 2}px ${sp.lg}px`,
            }}
          >
            Sign in
          </span>
          <span
            className="theme-sample-button"
            style={{ borderRadius: tokens.button.radius, border: `1px solid ${c.primary}`, background: c.surface, color: c.primary, fontSize: f(15), padding: `${sp.sm + 2}px ${sp.lg}px` }}
          >
            Cancel
          </span>
        </div>
        <div style={{ fontSize: f(13), color: c.primary }}>Forgot password?</div>
      </div>
    </div>
  );
}

/**
 * App Theme (Increment 79): the Project Manager sets the look of the whole generated app - a preset, colours,
 * font size, corner radius, density, button / input / title bar style. Saved with the project's device settings.
 */
export default function ProjectAppTheme({ projectId, project }) {
  const legacyPrimary = project?.settings?.themePrimaryColor || null;
  const [value, setValue] = useState(null);
  const [state, setState] = useState({ busy: false, error: '', success: '' });

  useEffect(() => {
    let active = true;
    http
      .get(`/projects/${projectId}/device-permissions`)
      .then((r) => active && setValue(normalizeAppTheme(r?.settings?.appTheme || null, legacyPrimary)))
      .catch((e) => active && setState({ busy: false, error: e.message, success: '' }));
    return () => {
      active = false;
    };
  }, [projectId, legacyPrimary]);

  const tokens = useMemo(() => (value ? buildTheme(value) : null), [value]);
  if (!value) return <section className="card card-body mt-3 settings-section">Loading app theme…</section>;
  const problems = appThemeErrors(value);
  const set = (patch) => setValue((v) => ({ ...v, ...patch }));
  const setColor = (k, c) => setValue((v) => ({ ...v, preset: 'custom', colors: { ...v.colors, [k]: c } }));
  const applyPreset = (key) => setValue((v) => ({ ...v, preset: key, colors: { ...THEME_PRESETS[key].colors } }));

  const save = async () => {
    setState({ busy: true, error: '', success: '' });
    try {
      // Read-modify-write: keep the other device settings exactly as stored.
      const current = (await http.get(`/projects/${projectId}/device-permissions`))?.settings || {};
      const body = { permissions: current.permissions || {}, orientation: current.orientation || 'portrait', reasons: current.reasons || {}, ...(current.locationPolicy ? { locationPolicy: current.locationPolicy } : {}), appTheme: value };
      await http.put(`/projects/${projectId}/device-permissions`, body);
      rememberPreviewTheme(value, legacyPrimary);
      setState({ busy: false, error: '', success: 'App theme saved. The designer canvas and Preview show it; regenerate the app to apply it on phones.' });
    } catch (e) {
      setState({ busy: false, error: e.message, success: '' });
    }
  };

  const choice = (key, label) => (
    <div className="col-6 col-lg-4" key={key}>
      <label className="form-label small mb-1" htmlFor={`theme-${key}`}>
        {label}
      </label>
      <select id={`theme-${key}`} className="form-select form-select-sm" value={value[key]} onChange={(e) => set({ [key]: e.target.value })}>
        {CHOICES[key].map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <section className="card card-body mt-3 settings-section app-theme-section">
      <h5>
        <i className="bi bi-palette me-2" aria-hidden="true" />
        App Theme
      </h5>
      <p className="small text-muted">The look of the whole app: every screen and control uses these colours and styles unless a design overrides them.</p>
      {state.error && (
        <div role="alert" className="alert alert-danger py-2">
          {state.error}
        </div>
      )}
      {state.success && (
        <div role="status" className="alert alert-success py-2">
          {state.success}
        </div>
      )}
      <div className="app-theme-grid">
        <div>
          <div className="form-label small fw-semibold mb-1">Start from a preset</div>
          <div className="theme-presets">
            {Object.entries(THEME_PRESETS).map(([key, p]) => (
              <button
                type="button"
                key={key}
                className={`theme-preset ${value.preset === key ? 'is-active' : ''}`}
                aria-pressed={value.preset === key}
                onClick={() => applyPreset(key)}
              >
                <span className="theme-preset-swatch" style={{ background: `linear-gradient(135deg, ${p.colors.primary} 50%, ${p.colors.background} 50%)` }} />
                {p.label}
              </button>
            ))}
          </div>
          <div className="form-label small fw-semibold mt-3 mb-1">Colours {value.preset === 'custom' && <span className="badge text-bg-light">Custom</span>}</div>
          <div className="theme-colors">
            {COLOR_FIELDS.map(([k, label, hint]) => (
              <label key={k} className="theme-color" title={hint || label}>
                <input type="color" value={value.colors[k]} onChange={(e) => setColor(k, e.target.value)} aria-label={label} />
                <span>{label}</span>
              </label>
            ))}
          </div>
          <div className="row g-2 mt-2">
            {choice('fontSize', 'Font size')}
            {choice('density', 'Spacing')}
            <div className="col-6 col-lg-4">
              <label className="form-label small mb-1" htmlFor="theme-radius">
                Corner radius: {value.radius}
              </label>
              <input id="theme-radius" type="range" className="form-range" min={0} max={24} value={value.radius} onChange={(e) => set({ radius: Number(e.target.value) })} />
            </div>
            {choice('buttonShape', 'Button shape')}
            {choice('buttonStyle', 'Button style')}
            {choice('inputStyle', 'Input style')}
            {choice('headerStyle', 'Title bar')}
            <div className="col-6 col-lg-4 d-flex align-items-end">
              <div className="form-check mb-1">
                <input id="theme-center" type="checkbox" className="form-check-input" checked={value.centerTitle} onChange={(e) => set({ centerTitle: e.target.checked })} />
                <label className="form-check-label small" htmlFor="theme-center">
                  Centre the title
                </label>
              </div>
            </div>
          </div>
          {problems.length > 0 && <div className="alert alert-warning small py-2 mt-2 mb-0">{problems.map((p) => p.message).join(' ')}</div>}
        </div>
        <ThemeSample tokens={tokens} title={project?.settings?.appDisplayName || project?.projectName} />
      </div>
      <div className="d-flex justify-content-end gap-2 mt-3">
        <button type="button" className="btn btn-light-cancel" onClick={() => applyPreset('corporateBlue')} disabled={state.busy}>
          Reset to default
        </button>
        <button type="button" className="btn btn-primary" onClick={save} disabled={state.busy || problems.length > 0}>
          {state.busy ? 'Saving…' : 'Save App Theme'}
        </button>
      </div>
    </section>
  );
}
