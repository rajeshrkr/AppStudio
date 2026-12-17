import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { usePreviewTheme } from '../../shared/theme/usePreviewTheme';
import { theme as previewTheme } from '@app-template/theme/theme';
import MessageHost from '@app-template/components/MessageHost';
import { OverlayContext } from '@app-template/components/Overlay';
import { resetMessages } from '@app-template/services/messages';
import { setUploadTransport } from '@app-template/services/upload';
import PageHeader from '../../shared/components/layout/PageHeader';
import ConfirmDialog from '../../shared/components/feedback/ConfirmDialog';
import ErrorAlert from '../../shared/components/feedback/ErrorAlert';
import { InlineLoading } from '../../shared/components/feedback/LoadingOverlay';
import { useApiQuery } from '../../shared/hooks/useApiQuery';
import { fitPhone, useAvailableSize } from '../../shared/hooks/useAvailableSize';
import { gatewayService } from '../dataSources/gatewayService';
import { stepType } from '../screenDesigner/model/workflowOps';
import { previewService } from './previewService';
import PreviewScreen, { createPreviewScreen } from './runtime/PreviewScreen';
import { clearPreviewUser, onPreviewUser, PROJECT_PROCEDURE, previewUser, runProjectProcedure, setPreviewSignIn } from './runtime/previewDataSources';
import { http as studioHttp } from '../../shared/api/httpClient';
import { createAppState } from './runtime/screenStore';
import { initialAppValues } from '@app-template/services/appVariables';
import WorkflowTraceCanvas from './WorkflowTraceCanvas';
import SPResultInspector from './SPResultInspector';

const DEVICES = {
  androidSmall: { label: 'Android · Small', width: 360, height: 640, platform: 'android' },
  android: { label: 'Android · Standard', width: 393, height: 852, platform: 'android' },
  androidLarge: { label: 'Android · Large', width: 412, height: 915, platform: 'android' },
  iphone: { label: 'iPhone', width: 390, height: 844, platform: 'ios' },
  iphoneLarge: { label: 'iPhone · Large', width: 430, height: 932, platform: 'ios' },
  androidTablet: { label: 'Android · Tablet', width: 800, height: 1280, platform: 'android' },
  ipad: { label: 'iPad', width: 820, height: 1180, platform: 'ios' },
  custom: { label: 'Custom', width: 390, height: 844, platform: 'custom' },
};
const clampDimension = (value, fallback) => Math.max(240, Math.min(1600, Number(value) || fallback));
const OUTCOME = { next: 'then', onError: 'failed', nextTrue: 'yes', nextFalse: 'no' };
const MAX_TRACE = 300;

/** Reads a browser File as base64 text (no data: prefix). */
function readBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file.file);
  });
}

/** Short JSON for the step inspector (long responses are cut). */
function detailJson(value, limit = 6000) {
  let text;
  try {
    text = JSON.stringify(value, null, 2);
  } catch {
    text = String(value);
  }
  return text && text.length > limit ? `${text.slice(0, limit)}\n… (cut at ${limit} characters)` : text;
}

/** Inspector body of a trace line: inputs sent, the response (result sets as small tables) or the error. */
function TraceDetail({ detail }) {
  const sets = Array.isArray(detail.response?.resultSets) ? detail.response.resultSets : null;
  return (
    <div className="trace-detail">
      {detail.inputs && (
        <>
          <div className="trace-detail-title">Inputs sent</div>
          {Object.keys(detail.inputs).length ? (
            <table className="trace-kv">
              <tbody>
                {Object.entries(detail.inputs).map(([k, v]) => (
                  <tr key={k}>
                    <th>@{k}</th>
                    <td>{v === null || v === undefined || v === '' ? <em>empty</em> : String(typeof v === 'object' ? JSON.stringify(v) : v)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="text-muted">No inputs.</div>
          )}
        </>
      )}
      {detail.request && (
        <>
          <div className="trace-detail-title">Request</div>
          <pre>{detailJson(detail.request)}</pre>
        </>
      )}
      {sets &&
        sets.map((set, i) => (
          <div key={i}>
            <div className="trace-detail-title">
              Result set {i + 1} · {set.rowCount ?? (set.rows || []).length} row{(set.rowCount ?? (set.rows || []).length) === 1 ? '' : 's'}
            </div>
            {(set.rows || []).length > 0 && (
              <div className="trace-rows">
                <table>
                  <thead>
                    <tr>
                      {(set.columns?.length ? set.columns : Object.keys(set.rows[0])).map((c) => (
                        <th key={c}>{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {set.rows.slice(0, 10).map((row, r) => (
                      <tr key={r}>
                        {(set.columns?.length ? set.columns : Object.keys(set.rows[0])).map((c) => (
                          <td key={c}>{row[c] === null || row[c] === undefined ? '' : String(row[c])}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {set.rows.length > 10 && <div className="text-muted">First 10 of {set.rows.length} rows.</div>}
              </div>
            )}
          </div>
        ))}
      {detail.response !== undefined && !sets && (
        <>
          <div className="trace-detail-title">Response</div>
          <pre>{detailJson(detail.response)}</pre>
        </>
      )}
      {detail.error && (
        <>
          <div className="trace-detail-title">Error</div>
          <div className="trace-detail-error">{detail.error}</div>
        </>
      )}
    </div>
  );
}

/** One line of the step trace. Lines with details (data calls, errors) open the inspector when clicked. */
function TraceLine({ entry, onInspect }) {
  const [open, setOpen] = useState(false);
  const icon = {
    action: 'bi-lightning-charge',
    step: 'bi-dot',
    data: 'bi-database',
    error: 'bi-exclamation-triangle',
    log: 'bi-terminal',
    nav: 'bi-box-arrow-up-right',
  }[entry.kind];
  let text = entry.message;
  if (entry.kind === 'step') text = `${stepType(entry.action).label}${entry.outcome ? ` → ${OUTCOME[entry.outcome] || entry.outcome}` : ' …'}`;
  const className = `trace-line trace-${entry.kind} ${entry.outcome === 'onError' ? 'trace-failed' : ''} ${entry.detail ? 'has-detail' : ''} ${open ? 'is-open' : ''}`;
  return (
    <li className={className} data-node-id={entry.nodeId}>
      {entry.detail ? (
        <button type="button" className="trace-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <i className={`bi ${icon || 'bi-dot'}`} aria-hidden="true" />
          <span title={entry.title}>{text}</span>
          <i className={`bi ${open ? 'bi-chevron-up' : 'bi-chevron-down'} trace-chevron`} aria-hidden="true" />
        </button>
      ) : (
        <>
          <i className={`bi ${icon || 'bi-dot'}`} aria-hidden="true" />
          <span title={entry.title}>{text}</span>
        </>
      )}
      {entry.detail && (entry.detail.response !== undefined || entry.detail.error) && <button type="button" className="btn btn-sm btn-outline-primary ms-2 my-1" onClick={() => onInspect(entry)}><i className="bi bi-window" aria-hidden="true" /> SP Result Inspector</button>}
      {open && entry.detail && <TraceDetail detail={entry.detail} />}
    </li>
  );
}

/**
 * Browser preview (FR-PRV-001/002, Phase 4): runs a project's SAVED screens in a phone or tablet frame with the
 * app's own components, live Development/Testing data, actions, navigation and messages. Calls that can change
 * data are confirmed every time. A step trace shows which steps ran and where an action went.
 */
export default function PreviewPage() {
  const { projectId } = useParams();
  usePreviewTheme(projectId); // App Theme of this project on the canvas / in Preview
  const [searchParams, setSearchParams] = useSearchParams();
  const data = useApiQuery((signal) => previewService.get(projectId, signal), [projectId]);
  const [environment, setEnvironment] = useState('development');
  const [device, setDevice] = useState('android');
  const [orientation, setOrientation] = useState('portrait');
  const [zoom, setZoom] = useState('fit');
  // App sign-in (Increment 90): Preview simulates the app session; shows who is signed in.
  const [signIn, setSignIn] = useState(null);
  const [signedInUser, setSignedInUser] = useState(previewUser());
  useEffect(() => onPreviewUser(setSignedInUser), []);
  useEffect(() => {
    let active = true;
    studioHttp
      .get(`/projects/${projectId}/app-signin/settings`)
      .then((s) => {
        if (!active) return;
        setSignIn(s && s.enabled ? s : null);
        setPreviewSignIn(s);
      })
      .catch(() => active && setPreviewSignIn(null));
    return () => {
      active = false;
    };
  }, [projectId]);
  const [viewportRef, viewportSize] = useAvailableSize();
  const [customSize, setCustomSize] = useState({ width: 390, height: 844 });
  const [stack, setStack] = useState([]);
  const [trace, setTrace] = useState([]);
  const [inspectedEntry, setInspectedEntry] = useState(null);
  const [debugEnabled, setDebugEnabled] = useState(() => searchParams.get('debug') === '1');
  const [traceWorkflowFilter, setTraceWorkflowFilter] = useState(() => searchParams.get('workflow') || '');
  const [breakpoints, setBreakpoints] = useState({});
  const [debugPaused, setDebugPaused] = useState(null);
  const [debugCurrent, setDebugCurrent] = useState(null);
  const [debugHistory, setDebugHistory] = useState({});
  const [selectedDebugNode, setSelectedDebugNode] = useState(null);
  const debuggerRef = useRef({ enabled: false, breakpoints: {}, mode: 'continue', resume: null, stopped: false });
  debuggerRef.current.enabled = debugEnabled;
  debuggerRef.current.breakpoints = breakpoints;
  const debugController = useMemo(() => ({
    beforeStep(info) {
      const d = debuggerRef.current;
      if (d.stopped) return Promise.resolve(false);
      setDebugCurrent(info);
      if (!d.enabled || (d.mode !== 'step' && !d.breakpoints[`${info.workflowId}:${info.nodeId}`])) return Promise.resolve(true);
      return new Promise((resolve) => {
        d.resume = resolve;
        setDebugPaused(info);
      });
    },
    afterStep(info) {
      setDebugCurrent((prev) => prev && prev.nodeId === info.nodeId ? { ...prev, outcome: info.outcome, error: info.error } : prev);
      setDebugHistory(prev => ({ ...prev, [`${info.workflowId}:${info.nodeId}`]: info }));
    },
  }), []);
  const resumeDebug = (mode) => {
    const d = debuggerRef.current;
    d.mode = mode;
    const resume = d.resume;
    d.resume = null;
    setDebugPaused(null);
    if (resume) resume(true);
  };
  const stopDebug = () => {
    const d = debuggerRef.current;
    d.stopped = true;
    const resume = d.resume;
    d.resume = null;
    setDebugPaused(null);
    if (resume) resume(false);
  };
  const [runKey, setRunKey] = useState(0);
  const [confirm, setConfirm] = useState(null); // { text, resolve }
  const overlayRef = useRef(null);
  const traceRef = useRef(null);
  const [overlayEl, setOverlayEl] = useState(null);

  const screens = useMemo(() => data.data?.screens || [], [data.data]);
  const byRoute = useMemo(() => new Map(screens.map((s) => [s.design.screen.routeName, s])), [screens]);
  const initial = screens.find((s) => s.design.screen.isInitial) || screens[0] || null;
  const startId = searchParams.get('screen');
  const start = screens.find((s) => String(s.screenId) === startId) || initial;

  const visibleTrace = traceWorkflowFilter ? trace.filter((e) => e.workflowId === traceWorkflowFilter || (e.kind === 'data' && e.workflowId === traceWorkflowFilter)) : trace;

  const addTrace = useCallback((entry) => {
    setTrace((list) => {
      if (entry.kind === 'outcome') {
        const i = list.findLastIndex((e) => e.kind === 'step' && e.nodeId === entry.nodeId && !e.outcome);
        if (i < 0) return list;
        const next = list.slice();
        next[i] = { ...next[i], outcome: entry.outcome };
        return next;
      }
      return [...list, { ...entry, at: Date.now(), id: `${Date.now()}-${Math.random()}` }].slice(-MAX_TRACE);
    });
  }, []);

  const confirmWrite = useCallback((text) => new Promise((resolve) => setConfirm({ text, resolve })), []);

  // Build a screen for a stack entry. Navigation is defined below and reached through a ref, so screens
  // created earlier always navigate on the current stack.
  const navRef = useRef(null);
  // App variables (Increment 81): one store per preview run, shared by every screen; restart clears them.
  const appStateRef = useRef(null);
  const makeScreen = useCallback(
    (entry, params) =>
      createPreviewScreen({
        design: entry.design,
        params,
        projectId,
        environment,
        gatewayOperations: data.data?.gatewayOperations || [],
        confirmWrite,
        navigation: {
          push: (routeName, p) => navRef.current.push(routeName, p),
          replace: (routeName, p) => navRef.current.replace(routeName, p),
          reset: (routeName, p) => navRef.current.reset(routeName, p),
          back: () => navRef.current.back(),
          canGoBack: () => navRef.current.canGoBack(),
          home: () => navRef.current.home(),
        },
        trace: addTrace,
        debugController,
        appState: appStateRef.current || (appStateRef.current = createAppState(initialAppValues(data.data?.appVariables || []))),
      }),
    [projectId, environment, data.data, confirmWrite, addTrace, debugController],
  );

  const stackRef = useRef(stack);
  stackRef.current = stack;
  navRef.current = {
    push(routeName, params) {
      const entry = byRoute.get(routeName);
      if (!entry) throw new Error(`Screen "${routeName}" is not in this project or has no saved design.`);
      addTrace({
        kind: 'nav',
        message: `Open ${entry.design.screen.title}${
          params && Object.keys(params).length
            ? ` (${Object.entries(params)
                .map(([k, v]) => `${k}=${v}`)
                .join(', ')})`
            : ''
        }`,
      });
      setStack((s) => [...s, { key: `${routeName}-${Date.now()}`, entry, screen: makeScreen(entry, params) }]);
    },
    // Navigate with mode "replace" / "reset": the target screen takes the place of the current one,
    // so Back does not return to it (e.g. Login -> Employee).
    replace(routeName, params) {
      const entry = byRoute.get(routeName);
      if (!entry) throw new Error(`Screen "${routeName}" is not in this project or has no saved design.`);
      addTrace({ kind: 'nav', message: `Open ${entry.design.screen.title} (replaces the current screen)` });
      setStack((s) => [...s.slice(0, -1), { key: `${routeName}-${Date.now()}`, entry, screen: makeScreen(entry, params) }]);
    },
    // Navigate with mode "reset": the target screen becomes the only screen (no Back), as in the generated app.
    reset(routeName, params) {
      const entry = byRoute.get(routeName);
      if (!entry) throw new Error(`Screen "${routeName}" is not in this project or has no saved design.`);
      addTrace({ kind: 'nav', message: `Open ${entry.design.screen.title} (starts again from this screen)` });
      setStack([{ key: `${routeName}-${Date.now()}`, entry, screen: makeScreen(entry, params) }]);
    },
    back() {
      addTrace({ kind: 'nav', message: 'Back' });
      setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
    },
    canGoBack: () => stackRef.current.length > 1,
    // Back with nothing to go back to opens the initial screen, like router.replace('/') in the app.
    home() {
      if (!initial) return;
      addTrace({ kind: 'nav', message: `Open ${initial.design.screen.title}` });
      setStack([{ key: `home-${Date.now()}`, entry: initial, screen: makeScreen(initial, {}) }]);
    },
  };

  // (Re)start the preview: first screen, fresh state, no messages.
  useEffect(() => {
    if (!start) return;
    appStateRef.current = null;
    resetMessages();
    setTrace([]);
    setStack([{ key: `start-${runKey}`, entry: start, screen: makeScreen(start, {}) }]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start?.screenId, runKey, environment, data.data]);

  // File Upload in preview goes through the Studio server (REST) or the gateway as the signed-in user.
  useEffect(() => {
    setUploadTransport({
      async rest(target, file) {
        const method = target.method || 'POST';
        if (!(await confirmWrite(`Upload ${file.name} with ${method} ${target.path} to the ${environment === 'testing' ? 'Testing' : 'Development'} API?`)))
          throw new Error('Cancelled in preview.');
        const result = await previewService.upload(projectId, {
          environment,
          target: { method, path: target.path, field: target.field },
          file: { name: file.name, mimeType: file.mimeType || null, contentBase64: await readBase64(file) },
          confirmWrite: true,
        });
        if (!(result.status >= 200 && result.status < 300))
          throw new Error((result.body && result.body.error && result.body.error.message) || `Upload failed (${result.status}).`);
        return result.body;
      },
      async gateway(target, file) {
        if (!(await confirmWrite(`Upload ${file.name} through the operation "${target.operationId}"?`))) throw new Error('Cancelled in preview.');
        const parameters = { [target.contentParam || 'Content']: await readBase64(file) };
        if (target.nameParam) parameters[target.nameParam] = file.name;
        if (target.typeParam) parameters[target.typeParam] = file.mimeType || 'application/octet-stream';
        // A project-allowed procedure ("connectionId:schema.procedure") runs like a data source does.
        const response = PROJECT_PROCEDURE.test(String(target.operationId || ''))
          ? await runProjectProcedure({ projectId, environment, operationId: target.operationId, parameters, confirmWrite: async () => true }) // Upload was confirmed above.
          : await gatewayService.execute(environment, target.operationId, parameters, { confirmWrite: true });
        const first = response && response.resultSets && response.resultSets[0];
        return first && first.rows && first.rows.length ? first.rows[0] : null;
      },
    });
    return () => setUploadTransport(null);
  }, [projectId, environment, confirmWrite]);

  // Keep the newest trace line in view.
  useEffect(() => {
    if (traceRef.current) traceRef.current.scrollTop = traceRef.current.scrollHeight;
  }, [trace]);

  useEffect(() => {
    setOverlayEl(overlayRef.current);
  }, [stack.length]);
  const overlay = useMemo(() => (overlayEl ? { portal: (element) => createPortal(element, overlayEl) } : null), [overlayEl]);

  const top = stack[stack.length - 1];
  const project = data.data?.project;
  const envUrl = data.data?.environments?.[environment]?.apiBaseUrl;
  const preset = DEVICES[device];
  const baseWidth = device === 'custom' ? clampDimension(customSize.width, 390) : preset.width;
  const baseHeight = device === 'custom' ? clampDimension(customSize.height, 844) : preset.height;
  const width = orientation === 'portrait' ? baseWidth : baseHeight;
  const height = orientation === 'portrait' ? baseHeight : baseWidth;
  // Fit: the phone fits the space left on the screen (laptops too): readable size, shorter phone; the screen
  // content scrolls inside the phone. 50 / 75 / 100%: the full device height at that size.
  const fit = zoom === 'fit'
    ? fitPhone({ deviceWidth: width, deviceHeight: height, availableWidth: viewportSize.width - 24, availableHeight: viewportSize.height - 20 })
    : { scale: Number(zoom) / 100, visibleHeight: height };
  const scale = fit.scale;
  const frameHeight = fit.visibleHeight;
  const usesRest = screens.some((s) => (s.design?.dataSources || []).some((d) => d.kind && d.kind !== 'gateway'));

  return (
    <>
      <PageHeader
        breadcrumbs={[
          { label: 'Projects', to: '/projects' },
          { label: project?.projectName || `Project ${projectId}`, to: `/projects/${projectId}` },
          { label: 'Preview' },
        ]}
        title="Preview"
        actions={
          top ? (
            <Link className="btn btn-outline-primary" to={`/projects/${projectId}/screens/${top.entry.screenId}/designer`}>
              <i className="bi bi-pencil-square me-1" aria-hidden="true" />
              Open in designer
            </Link>
          ) : null
        }
      />
      <ErrorAlert error={data.error} title="Could not load the project" onRetry={data.reload} retrying={data.loading} />
      {data.loading && !data.data && (
        <div className="surface-card">
          <InlineLoading text="Loading saved screens..." />
        </div>
      )}
      {data.data && screens.length === 0 && (
        <div className="surface-card planned-feature">
          <span className="planned-icon" aria-hidden="true">
            <i className="bi bi-play-circle" />
          </span>
          <h2>Nothing to preview yet</h2>
          <p>Save a design for at least one screen of this project, then preview it here.</p>
        </div>
      )}
      {data.data && screens.length > 0 && (
        <div className="preview-layout">
          <section className="surface-card preview-stage" aria-label="Preview">
            <div className="preview-toolbar">
              <label className="preview-field">
                <span>Start at</span>
                <select
                  className="form-select form-select-sm"
                  aria-label="Start screen"
                  value={start ? String(start.screenId) : ''}
                  onChange={(e) => setSearchParams({ screen: e.target.value }, { replace: true })}
                >
                  {screens.map((s) => (
                    <option key={s.screenId} value={s.screenId}>
                      {s.design.screen.title} · v{s.designVersionNo}
                      {s.design.screen.isInitial ? ' (initial)' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="preview-field">
                <span>Data</span>
                <select className="form-select form-select-sm" aria-label="Environment" value={environment} onChange={(e) => setEnvironment(e.target.value)}>
                  <option value="development">Development</option>
                  <option value="testing">Testing</option>
                </select>
              </label>
              <label className="preview-field">
                <span>Device</span>
                <select className="form-select form-select-sm" aria-label="Device preset" value={device} onChange={(e) => setDevice(e.target.value)}>
                  {Object.entries(DEVICES).map(([key, d]) => <option key={key} value={key}>{d.label}</option>)}
                </select>
              </label>
              <label className="preview-field" title="Orientation">
                <i className="bi bi-phone-flip" aria-hidden="true" />
                <select className="form-select form-select-sm" aria-label="Orientation" value={orientation} onChange={(e) => setOrientation(e.target.value)}>
                  <option value="portrait">Portrait</option><option value="landscape">Landscape</option>
                </select>
              </label>
              <label className="preview-field">
                <span>Zoom</span>
                <select className="form-select form-select-sm" aria-label="Preview zoom" value={zoom} onChange={(e) => setZoom(e.target.value)}>
                  <option value="fit">Fit</option><option value="50">50%</option><option value="75">75%</option><option value="100">100%</option>
                </select>
              </label>
              {device === 'custom' && (
                <div className="d-flex gap-1 align-items-center" aria-label="Custom device size">
                  <input type="number" min="240" max="1600" className="form-control form-control-sm" style={{ width: 78 }} aria-label="Custom width" value={customSize.width} onChange={(e) => setCustomSize((v) => ({ ...v, width: e.target.value }))} />
                  <span>×</span>
                  <input type="number" min="240" max="1600" className="form-control form-control-sm" style={{ width: 78 }} aria-label="Custom height" value={customSize.height} onChange={(e) => setCustomSize((v) => ({ ...v, height: e.target.value }))} />
                </div>
              )}
              <button type="button" className="btn btn-sm btn-light-cancel ms-auto" onClick={() => { clearPreviewUser(); setRunKey((k) => k + 1); }} title="Restart: start again with fresh data (signs out the Preview user)" aria-label="Restart">
                <i className="bi bi-arrow-clockwise" aria-hidden="true" />
              </button>
            </div>
            {!envUrl && usesRest && (
              <div className="alert alert-warning py-2 small mb-2">
                No API base URL for {environment === 'testing' ? 'Testing' : 'Development'} in the project settings: REST data sources will report an error.
                Stored-procedure data still works.
              </div>
            )}
            <div className="preview-info" role="status" title="Runs the saved screens with live data. Save in the designer to preview your latest changes. Browser simulation, not a native emulator.">
              {signIn ? (
                <span className={`me-2 ${signedInUser ? 'text-success' : 'text-warning'}`} title="App sign-in: @UserID and @DeviceID are filled by the server in every call">
                  <i className="bi bi-person-lock me-1" aria-hidden="true" />
                  {signedInUser ? `Signed in as ${signedInUser} (Preview device)` : 'Not signed in - run the login screen'}
                </span>
              ) : null}
              {preset.label} · {width} × {height} · {Math.round(scale * 100)}%{frameHeight < height ? ` · phone shortened to fit, screen scrolls` : ''}
            </div>
            <div className="canvas-viewport preview-viewport" ref={viewportRef} style={zoom === 'fit' ? { minHeight: 0 } : undefined}>
              <div className="preview-device-space" style={{ width: (width + 16) * scale, height: (frameHeight + 16) * scale }}>
              <div className={`device-frame preview-frame preview-platform-${preset.platform}`} style={{ width: width + 16, height: frameHeight + 16, maxWidth: 'none', transform: `scale(${scale})`, transformOrigin: 'top left' }} data-testid="preview-frame">
                {/* Screens with "Hide title bar" show no header (only a back button when there is a screen to go back to). */}
                {top?.entry.design.screen?.hideHeader ? (
                  stack.length > 1 ? (
                    <button type="button" className="preview-back preview-back-floating" aria-label="Back" onClick={() => navRef.current.back()}>
                      <i className="bi bi-chevron-left" aria-hidden="true" />
                    </button>
                  ) : null
                ) : (
                <div className={`device-header preview-header ${previewTheme.header.centerTitle ? 'is-centered' : ''}`} style={{ background: previewTheme.header.background, color: previewTheme.header.text }}>
                  {stack.length > 1 ? (
                    <button type="button" className="preview-back" aria-label="Back" onClick={() => navRef.current.back()}>
                      <i className="bi bi-chevron-left" aria-hidden="true" />
                    </button>
                  ) : null}
                  <span className="text-truncate">{top ? top.entry.design.screen.title : ''}</span>
                </div>
                )}
                <div className="preview-body">
                  <OverlayContext.Provider value={overlay}>
                    {stack.map((s, i) => (
                      <div key={s.key} className="preview-screen" style={{ display: i === stack.length - 1 ? 'flex' : 'none' }}>
                        <PreviewScreen screen={s.screen} focused={i === stack.length - 1} layoutWidth={width} />
                      </div>
                    ))}
                  </OverlayContext.Provider>
                  <div className="preview-overlay" ref={overlayRef} />
                  <MessageHost />
                </div>
              </div>
              </div>
            </div>
          </section>
          <aside className="surface-card preview-side" aria-label="Step trace">
            <div className="preview-side-head">
              <span>Step trace</span>
              <button type="button" className="btn btn-sm btn-link p-0" onClick={() => setTrace([])} disabled={!trace.length}>
                Clear
              </button>
            </div>
            <div className="p-2 border-bottom" style={{fontSize: 12}}>
              <label className="form-label mb-1" htmlFor="preview-workflow-trace-filter">Workflow trace filter</label>
              <select id="preview-workflow-trace-filter" className="form-select form-select-sm mb-2" value={traceWorkflowFilter} onChange={(e) => setTraceWorkflowFilter(e.target.value)}>
                <option value="">All workflow events</option>
                {(stack[stack.length - 1]?.screen?.design?.workflows || []).map((w) => <option key={w.id} value={w.id}>{w.name || w.id}</option>)}
                {traceWorkflowFilter && !(stack[stack.length - 1]?.screen?.design?.workflows || []).some((w) => w.id === traceWorkflowFilter) && <option value={traceWorkflowFilter}>Selected workflow (not on current screen)</option>}
              </select>
              {traceWorkflowFilter && <div className="text-muted mb-2">Showing captured entries for the selected workflow. Trigger the event in the preview to collect a new trace. Data without workflow identity remains in the full trace.</div>}
              <label className="d-flex align-items-center gap-2 mb-2"><input type="checkbox" checked={debugEnabled} onChange={(e) => { setDebugEnabled(e.target.checked); debuggerRef.current.stopped = false; debuggerRef.current.mode = 'continue'; }} /> Visual debug (Preview only)</label>
              {debugEnabled && <>
                <div className="d-flex gap-1 mb-2">
                  <button type="button" className="btn btn-sm btn-outline-primary" disabled={!debugPaused} onClick={() => resumeDebug('step')}>Step Over</button>
                  <button type="button" className="btn btn-sm btn-outline-success" disabled={!debugPaused} onClick={() => resumeDebug('continue')}>Continue</button>
                  <button type="button" className="btn btn-sm btn-outline-danger" onClick={stopDebug}>Stop</button>
                </div>
                <div className="small mb-1">{debugPaused ? `Paused before ${debugPaused.nodeId}` : debugCurrent ? `Current: ${debugCurrent.nodeId}` : 'Click a button in Preview to trace its workflow.'}</div>
                {debugCurrent && <details open={Boolean(debugPaused)}><summary>Selected node inputs / result</summary><pre className="small text-wrap" style={{maxHeight: 180, overflow: 'auto'}}>{JSON.stringify({event: debugCurrent.event, params: debugCurrent.params, args: debugCurrent.args, outcome: debugCurrent.outcome, error: debugCurrent.error}, (key, value) => /password|secret|token|authorization|apikey|connectionstring/i.test(key) ? '[MASKED]' : value, 2)}</pre></details>}
                <div className="small fw-semibold mt-2">Live execution flowchart · select a node to inspect · ● sets a breakpoint</div>
                {(() => {
                  const active = stack[stack.length - 1]?.screen?.design;
                  const workflow = (active?.workflows || []).find(w => w.id === (debugPaused || debugCurrent)?.workflowId);
                  const key = workflow && `${workflow.id}:${selectedDebugNode || debugCurrent?.nodeId}`;
                  const inspection = (key && debugHistory[key]) || ((selectedDebugNode === debugCurrent?.nodeId || !selectedDebugNode) ? debugCurrent : null);
                  return <>
                    <WorkflowTraceCanvas workflow={workflow} current={debugCurrent} paused={debugPaused} breakpoints={breakpoints} completed={debugHistory} selectedId={selectedDebugNode} onSelect={setSelectedDebugNode} onToggleBreakpoint={(id) => setBreakpoints(prev => ({ ...prev, [id]: !prev[id] }))} />
                    {inspection && <details open className="mt-2"><summary>Node inspection: {inspection.nodeId}</summary><pre className="small text-wrap p-2 bg-light" style={{maxHeight: 220, overflow: 'auto'}}>{detailJson(JSON.parse(JSON.stringify(inspection, (key, value) => /password|secret|token|authorization|apikey|connectionstring/i.test(key) ? '[MASKED]' : value)))}</pre></details>}
                    <div className="small text-muted mt-1">SP request/response rows and output details appear in the Step trace below. Breakpoints pause before execution; Step Over does not repeat the SP.</div>
                  </>;
                })()}
              </>}
            </div>
            {visibleTrace.length === 0 ? (
              <p className="designer-hint p-3 m-0">Use the app. Each action, its steps and their outcome appear here as they run. Click a data line to see what was sent and returned.</p>
            ) : (
              <ul className="trace-list" data-testid="trace" ref={traceRef}>
                {visibleTrace.map((e) => (
                  <TraceLine key={e.id} entry={e} onInspect={setInspectedEntry} />
                ))}
              </ul>
            )}
            <div className="preview-side-foot">
              <div>
                <i className="bi bi-info-circle me-1" aria-hidden="true" />
                {environment === 'testing' ? 'Testing' : 'Development'} data. Stored procedures run as you; REST calls go to {envUrl || 'no URL configured'}.
              </div>
              <div>Calls that can change data ask you first, every time. Custom JavaScript runs in a sandbox without network access.</div>
            </div>
          </aside>
        </div>
      )}
      <SPResultInspector entry={inspectedEntry} onClose={() => setInspectedEntry(null)} />
      <ConfirmDialog
        show={Boolean(confirm)}
        title="Change data?"
        confirmLabel="Run it"
        variant="primary"
        onConfirm={() => {
          confirm.resolve(true);
          setConfirm(null);
        }}
        onCancel={() => {
          confirm.resolve(false);
          setConfirm(null);
        }}
      >
        {confirm?.text}
      </ConfirmDialog>
    </>
  );
}
