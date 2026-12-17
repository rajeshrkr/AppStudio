import { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { usePreviewTheme } from '../../shared/theme/usePreviewTheme';
import { designService, starterDesign } from './designService';
import { useApiQuery } from '../../shared/hooks/useApiQuery';
import { useToast } from '../../shared/components/feedback/ToastContext';
import PageHeader from '../../shared/components/layout/PageHeader';
import ErrorAlert from '../../shared/components/feedback/ErrorAlert';
import LoadingOverlay, { InlineLoading } from '../../shared/components/feedback/LoadingOverlay';
import ConfirmDialog from '../../shared/components/feedback/ConfirmDialog';
import DesignIssuesPanel from './components/DesignIssuesPanel';
import DesignCheckPanel from './components/DesignCheckPanel';
import { designCheck } from '@app-template/shared/designSystem';
import { theme as appTheme } from '@app-template/theme/theme';
import DesignHistoryPanel from './components/DesignHistoryPanel';
import DesignerSidePanel from './components/DesignerSidePanel';
import DataSourcesPanel from './data/DataSourcesPanel';
import DesignerWorkspace from './DesignerWorkspace';
import DebugConsole from './components/DebugConsole';
import ScreenTechnicalDocs from './ScreenTechnicalDocs';
import ScreenLifecycleExplorer from './ScreenLifecycleExplorer';
import './screen-lifecycle-explorer.css';
import ActionsWorkspace from './actions/ActionsWorkspace';
import { previewService, routesOf } from '../preview/previewService';
import { designHistoryReducer, initialHistory } from './model/designHistory';
import { getDef, setProjectCustomizations } from './model/catalogModel';
import { componentService } from '../components/componentService';
import { allNodes } from './model/treeOps';
import { pointerToNodeId } from './model/pointer';

const pretty = (value) => JSON.stringify(value, null, 2);

function parseDesign(text) {
  try {
    const design = JSON.parse(text);
    if (!design || typeof design !== 'object' || Array.isArray(design)) return { parseError: { field: '', message: 'The design must be a JSON object.' } };
    return { design };
  } catch (err) {
    const position = /position (\d+)/.exec(err.message);
    const where = position ? ` (line ${text.slice(0, Number(position[1])).split('\n').length})` : '';
    return { parseError: { field: '', message: `Not valid JSON${where}: ${err.message}` } };
  }
}

/**
 * The lowest schema a design needs: 1.1 for component style, 1.2 for CR-002 components and the modal actions.
 * Designs are only ever moved up, never down.
 */
export function requiredSchemaVersion(design) {
  const nodes = allNodes(design).map((x) => x.node);
  const actions = (design.workflows || []).flatMap((w) => w.nodes || []).map((n) => n.action);
  if (nodes.some((n) => getDef(n.type)?.since === '1.2') || actions.some((a) => a === 'OpenModal' || a === 'CloseModal' || a === 'ResetForm' || a === 'ClearData' || a === 'ResetToDefault' || ['CallAndCheck', 'StartTrip', 'StopTrip', 'CheckLocation'].includes(a))) return '1.2';
  if (nodes.some((n) => n.style)) return '1.1';
  return '1.0';
}
function forSave(design) {
  const needed = requiredSchemaVersion(design);
  return Number(needed.split('.')[1]) > Number(String(design.schemaVersion).split('.')[1] || 0) ? { ...design, schemaVersion: needed } : design;
}

/**
 * Screen Designer: visual drag-and-drop editing of the screen with live React Native previews (Phase 2B),
 * the Action editor (Phase 4), the Design JSON view, validation issues and version history.
 */
export default function ScreenDesignerPage() {
  const { projectId, screenId } = useParams();
  usePreviewTheme(projectId); // App Theme of this project on the canvas / in Preview
  const toast = useToast();
  const [history, dispatch] = useReducer(designHistoryReducer, initialHistory);
  const [searchParams] = useSearchParams();
  // /designer?mode=actions&action=wf_x opens the Action editor on that action (from the Actions page).
  const [mode, setMode] = useState(searchParams.get('mode') === 'actions' ? 'actions' : 'visual');
  const [rightTab, setRightTab] = useState('inspect');
  const [dataFocus, setDataFocus] = useState(null);
  const [device, setDevice] = useState('phone');
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState(null);
  const [savedJson, setSavedJson] = useState('');
  const [versionNo, setVersionNo] = useState(0);
  const [comment, setComment] = useState('');
  const [issues, setIssues] = useState({ status: 'idle', items: [] });
  const [busy, setBusy] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [viewing, setViewing] = useState(null); // { versionNo, design } read-only historic version
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [actionFocus, setActionFocus] = useState(() => (searchParams.get('action') ? { workflowId: searchParams.get('action'), stepId: null } : null)); // { workflowId, stepId } to open in the Action editor

  const current = useApiQuery((signal) => designService.getCurrent(screenId, signal), [screenId]);
  const versions = useApiQuery((signal) => designService.listVersions(screenId, signal), [screenId]);
  // Other screens of the project (saved designs) are the Navigate targets in the Action editor.
  const project = useApiQuery((signal) => previewService.get(projectId, signal), [projectId]);
  const routes = routesOf(project.data);
  // Built-in components as the project's component library version has them (added properties and events, defaults,
  // hidden properties). The designer shows the screen once they are known. A failure falls back to the standard ones.
  const customizations = useApiQuery((signal) => componentService.projectCustomizations(projectId, signal).catch(() => ({ customizations: {} })), [projectId]);
  if (customizations.data) setProjectCustomizations(customizations.data.customizations);
  const s = customizations.data ? current.data : null;

  useEffect(() => {
    if (!s) return;
    const design = s.design || starterDesign({ screenId: s.screenId, screenName: s.screenName });
    dispatch({ type: 'load', design });
    setSavedJson(s.design ? pretty(s.design) : '');
    setVersionNo(s.versionNo);
  }, [s]);

  const present = history.present;
  // JSON edits count as unsaved as soon as they are typed, before they are applied to the design.
  const jsonEdited = mode === 'json' && !viewing && Boolean(present) && jsonText !== pretty(present);
  const dirty = Boolean(present) && (pretty(present) !== savedJson || jsonEdited);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const notify = useCallback((message, variant = 'success') => (variant === 'error' ? toast.error(message) : toast.success(message)), [toast]);

  /** In JSON mode, pending text must parse before anything else happens. Returns the design or null. */
  const currentDesign = () => {
    if (mode !== 'json' || viewing) return viewing ? viewing.design : present;
    const parsed = parseDesign(jsonText);
    if (parsed.parseError) {
      setJsonError(parsed.parseError.message);
      setIssues({ status: 'invalid', items: [parsed.parseError] });
      setRightTab('issues');
      return null;
    }
    if (pretty(parsed.design) !== pretty(present)) dispatch({ type: 'apply', design: parsed.design });
    setJsonError(null);
    return parsed.design;
  };

  const switchMode = (next) => {
    if (next === mode) return;
    if (next === 'json') {
      setJsonText(pretty(viewing ? viewing.design : present));
      setJsonError(null);
      setMode('json');
      return;
    }
    if (mode === 'json' && !viewing && currentDesign() === null) return; // stay in JSON until it parses
    setMode(next);
  };
  const openAction = useCallback((workflowId, stepId = null) => {
    setActionFocus({ workflowId, stepId, at: Date.now() });
    setMode('actions');
  }, []);
  const clearActionFocus = useCallback(() => setActionFocus(null), []);

  const runValidate = async () => {
    const design = currentDesign();
    if (!design) return;
    setBusy('validating');
    setSaveError(null);
    setRightTab('issues');
    try {
      const result = await designService.validate(screenId, forSave(design));
      setIssues({ status: result.valid ? 'valid' : 'invalid', items: result.errors });
    } catch (err) {
      setSaveError(err);
    } finally {
      setBusy(null);
    }
  };

  const save = async (designToSave, saveComment) => {
    if (!designToSave) return false;
    setBusy('saving');
    setSaveError(null);
    try {
      const saved = await designService.save(screenId, { design: forSave(designToSave), comment: saveComment || null, expectedVersionNo: versionNo });
      dispatch({ type: 'load', design: saved.design });
      setSavedJson(pretty(saved.design));
      if (mode === 'json') setJsonText(pretty(saved.design));
      setVersionNo(saved.versionNo);
      setComment('');
      setIssues({ status: 'valid', items: [] });
      setViewing(null);
      versions.reload();
      toast.success(`Design saved as version ${saved.versionNo}.`);
      return true;
    } catch (err) {
      if (err.status === 400 && err.details?.length) {
        setIssues({ status: 'invalid', items: err.details });
        setRightTab('issues');
      }
      setSaveError(err);
      return false;
    } finally {
      setBusy(null);
    }
  };

  const openVersion = async (n) => {
    setBusy('opening');
    try {
      const v = await designService.getVersion(screenId, n);
      setViewing({ versionNo: n, design: v.design });
      if (mode === 'json') setJsonText(pretty(v.design));
    } catch (err) {
      setSaveError(err);
    } finally {
      setBusy(null);
    }
  };

  const closeViewing = () => {
    setViewing(null);
    if (mode === 'json') setJsonText(pretty(present));
  };

  const restore = async () => {
    const n = viewing.versionNo;
    const ok = await save(viewing.design, `Restored from version ${n}`);
    setConfirmRestore(false);
    if (ok) toast.success(`Version ${n} restored.`);
  };

  const dataSourceIndexOf = (field) => {
    const m = /^\/dataSources\/(\d+)/.exec(field || '');
    return m ? Number(m[1]) : null;
  };
  const workflowOf = (field) => {
    const m = /^\/workflows\/(\d+)(?:\/nodes\/(\d+))?/.exec(field || '');
    const design = viewing ? viewing.design : present;
    const wf = m && design ? (design.workflows || [])[Number(m[1])] : null;
    if (!wf) return null;
    return { workflowId: wf.id, stepId: m[2] !== undefined && wf.nodes?.[Number(m[2])] ? wf.nodes[Number(m[2])].id : null };
  };
  const locateIssue = (field) => {
    const wf = workflowOf(field);
    if (wf) {
      if (mode === 'json' && currentDesign() === null) return;
      openAction(wf.workflowId, wf.stepId);
      return;
    }
    const dsIndex = dataSourceIndexOf(field);
    if (dsIndex !== null) {
      if (mode === 'json') switchMode('visual');
      setDataFocus({ index: dsIndex, at: Date.now() });
      setRightTab('data');
      return;
    }
    const id = pointerToNodeId(viewing ? viewing.design : present, field);
    if (!id) return;
    if (mode === 'json') switchMode('visual');
    dispatch({ type: 'select', id });
    setRightTab('inspect');
  };

  const working = Boolean(busy);
  const viewHistory = viewing ? { ...initialHistory, present: viewing.design } : history;
  const issueCount = issues.status === 'invalid' ? issues.items.length : 0;
  const shownDesign = viewing ? viewing.design : present;
  const check = useMemo(() => (shownDesign ? designCheck(shownDesign, appTheme) : null), [shownDesign]);
  const rightTabs = [
    ['inspect', 'Inspect'],
    ['data', `Data${present?.dataSources?.length ? ` (${present.dataSources.length})` : ''}`],
    ['issues', `Issues${issueCount ? ` (${issueCount})` : ''}`],
    ['quality', `Design${check ? ` ${check.score}` : ''}`],
    ['history', 'History'],
  ];
  const jsonTabs = rightTabs.filter(([key]) => key !== 'inspect' && key !== 'data'); // edited visually; JSON mode edits the document itself
  const renderSide = (tab) =>
    tab === 'data' ? (
      <fieldset disabled={Boolean(viewing)} className="m-0 p-0 border-0">
        <DataSourcesPanel focusIndex={dataFocus?.index} key={dataFocus?.at || 'data'} />
      </fieldset>
    ) : tab === 'quality' ? (
      <DesignCheckPanel
        design={shownDesign}
        theme={appTheme}
        result={check}
        readOnly={Boolean(viewing) || mode === 'json'}
        onChange={(next, what) => {
          dispatch({ type: 'apply', design: next });
          notify(`Design check: ${what}. Undo reverts it.`);
        }}
        onLocate={locateIssue}
        canLocate={(f) => Boolean(pointerToNodeId(shownDesign, f))}
      />
    ) : tab === 'issues' ? (
      <DesignIssuesPanel
        status={issues.status}
        issues={issues.items}
        onIssueClick={locateIssue}
        canLocate={(f) => dataSourceIndexOf(f) !== null || Boolean(workflowOf(f)) || Boolean(pointerToNodeId(viewing ? viewing.design : present, f))}
      />
    ) : (
      <div className="p-3">
        <DesignHistoryPanel
          versions={versions.data?.items}
          loading={versions.loading}
          viewingVersionNo={viewing?.versionNo}
          busy={working}
          onOpen={openVersion}
        />
      </div>
    );

  return (
    <>
      <PageHeader
        breadcrumbs={[
          { label: 'Projects', to: '/projects' },
          { label: s?.projectName || `Project ${projectId}`, to: `/projects/${projectId}` },
          { label: 'Screens', to: `/projects/${projectId}/screens` },
          { label: s?.screenName || `Screen ${screenId}` },
          { label: 'Designer' },
        ]}
        title="Screen Designer"
        badge={
          s && (
            <span className="status-badge status-draft designer-version-badge">
              {s.screenName} · {versionNo ? `v${versionNo}` : 'not saved'}
              {dirty ? ' · unsaved changes' : ''}
            </span>
          )
        }
        actions={
          s && (
            <>
              <div className="btn-group" role="group" aria-label="Editor mode">
                <button
                  type="button"
                  className={`btn ${mode === 'visual' ? 'btn-primary' : 'btn-outline-primary'}`}
                  aria-pressed={mode === 'visual'}
                  onClick={() => switchMode('visual')}
                >
                  <i className="bi bi-grid-1x2 me-1" aria-hidden="true" />
                  Visual
                </button>
                <button
                  type="button"
                  className={`btn ${mode === 'actions' ? 'btn-primary' : 'btn-outline-primary'}`}
                  aria-pressed={mode === 'actions'}
                  onClick={() => switchMode('actions')}
                >
                  <i className="bi bi-diagram-3 me-1" aria-hidden="true" />
                  Actions{present?.workflows?.length ? ` (${present.workflows.length})` : ''}
                </button>
                <button type="button" className={`btn ${mode === 'lifecycle' ? 'btn-primary' : 'btn-outline-primary'}`} aria-pressed={mode === 'lifecycle'} onClick={() => switchMode('lifecycle')}><i className="bi bi-lightning-charge me-1" aria-hidden="true" />Lifecycle &amp; Events</button>
                <button type="button" className={`btn ${mode === 'docs' ? 'btn-primary' : 'btn-outline-primary'}`} aria-pressed={mode === 'docs'} onClick={() => switchMode('docs')}><i className="bi bi-file-earmark-code me-1" aria-hidden="true" />Technical Docs</button>
                <button
                  type="button"
                  className={`btn ${mode === 'json' ? 'btn-primary' : 'btn-outline-primary'}`}
                  aria-pressed={mode === 'json'}
                  onClick={() => switchMode('json')}
                >
                  <i className="bi bi-braces me-1" aria-hidden="true" />
                  JSON
                </button>
              </div>
              <Link
                className="btn btn-outline-primary"
                to={`/projects/${projectId}/preview?screen=${screenId}`}
                title={dirty ? 'Preview runs the saved design. Save first to preview your changes.' : 'Run the saved screens in the browser'}
              >
                <i className="bi bi-play-circle me-1" aria-hidden="true" />
                Preview
              </Link>
              <button type="button" className="btn btn-outline-primary" onClick={runValidate} disabled={working}>
                {busy === 'validating' ? (
                  <span className="spinner-border spinner-border-sm me-1" aria-hidden="true" />
                ) : (
                  <i className="bi bi-check2-square me-1" aria-hidden="true" />
                )}
                Validate
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => save(currentDesign(), comment)}
                disabled={working || Boolean(viewing) || (!dirty && versionNo > 0 && mode !== 'json')}
              >
                {busy === 'saving' ? (
                  <span className="spinner-border spinner-border-sm me-1" aria-hidden="true" />
                ) : (
                  <i className="bi bi-save me-1" aria-hidden="true" />
                )}
                Save
              </button>
            </>
          )
        }
      />
      <ErrorAlert error={current.error} title="Could not load screen design" onRetry={current.reload} retrying={current.loading} />
      <ErrorAlert
        error={saveError}
        title={saveError?.status === 409 ? 'Conflict' : saveError?.status === 400 ? 'Design not saved' : 'Request failed'}
        onDismiss={() => setSaveError(null)}
      />
      {(current.loading || customizations.loading) && !present && (
        <div className="surface-card">
          <InlineLoading text="Loading design..." />
        </div>
      )}

      {viewing && (
        <div className="viewing-banner rounded mb-2">
          <span>
            <i className="bi bi-clock-history me-1" aria-hidden="true" />
            Viewing version {viewing.versionNo} (read-only)
          </span>
          <span className="d-flex gap-2">
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setConfirmRestore(true)} disabled={working}>
              Restore as new version
            </button>
            <button type="button" className="btn btn-sm btn-light-cancel" onClick={closeViewing} disabled={working}>
              Back to current
            </button>
          </span>
        </div>
      )}

      {present && mode === 'visual' && (
        <DesignerWorkspace
          history={viewHistory}
          dispatch={viewing ? () => {} : dispatch}
          readOnly={Boolean(viewing)}
          device={device}
          onDeviceChange={setDevice}
          notify={notify}
          rightTabs={rightTabs}
          rightTab={rightTab}
          onRightTab={setRightTab}
          renderRight={renderSide}
          onOpenAction={openAction}
        />
      )}

      {present && mode === 'actions' && issueCount > 0 && (
        <div className="alert alert-warning actions-issues-note" role="status">
          <i className="bi bi-exclamation-triangle" aria-hidden="true" />
          {issueCount} issue{issueCount === 1 ? '' : 's'} found. Actions and steps with issues are marked in red.
          <button
            type="button"
            className="btn btn-sm btn-link p-0 ms-auto"
            onClick={() => {
              setMode('visual');
              setRightTab('issues');
            }}
          >
            Show all issues
          </button>
        </div>
      )}
      {present && mode === 'actions' && (
        <ActionsWorkspace
          history={viewHistory}
          dispatch={viewing ? () => {} : dispatch}
          readOnly={Boolean(viewing)}
          notify={notify}
          routes={routes}
          issues={issues.status === 'invalid' ? issues.items : []}
          focus={actionFocus}
          onFocusHandled={clearActionFocus}
        />
      )}

      {present && mode === 'lifecycle' && (
        <ScreenLifecycleExplorer design={viewing?.design ?? present} issues={issues.status === 'invalid' ? issues.items : []} onOpenWorkflow={(workflowId) => openAction(workflowId)} previewHref={`/projects/${projectId}/preview?screen=${screenId}`} />
      )}

      {present && mode === 'docs' && (
        <ScreenTechnicalDocs design={viewing?.design ?? present} screenId={screenId} screenName={s?.screenName ?? 'Screen'} versionNo={viewing?.versionNo ?? versionNo} dirty={!viewing && dirty} onOpenActions={() => switchMode('actions')} />
      )}

      {present && mode === 'json' && (
        <div className="json-mode-layout">
          <div className="json-mode surface-card">
            <div className="json-mode-head">
              <span className="small text-muted">
                Full screen design (Design JSON {present.schemaVersion}). Changes apply when you switch to Visual, Validate or Save.
              </span>
              <button
                type="button"
                className="btn btn-sm btn-light-cancel"
                disabled={Boolean(viewing)}
                onClick={() => {
                  const p = parseDesign(jsonText);
                  if (p.design) {
                    setJsonText(pretty(p.design));
                    setJsonError(null);
                  } else setJsonError(p.parseError.message);
                }}
              >
                <i className="bi bi-text-indent-left me-1" aria-hidden="true" />
                Format
              </button>
            </div>
            {jsonError && <div className="alert alert-danger py-2 small m-2">{jsonError}</div>}
            <textarea
              className="design-json-editor"
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              readOnly={Boolean(viewing) || working}
              spellCheck={false}
              aria-label="Design JSON"
            />
          </div>
          <DesignerSidePanel
            className="surface-card"
            ariaLabel="Issues and history"
            tabs={jsonTabs}
            active={['inspect', 'data'].includes(rightTab) ? 'issues' : rightTab}
            onChange={setRightTab}
          >
            {renderSide(['inspect', 'data'].includes(rightTab) ? 'issues' : rightTab)}
          </DesignerSidePanel>
        </div>
      )}

      {present && !viewing && (
        <div className="designer-save-row surface-card mt-2">
          <input
            className="form-control form-control-sm"
            placeholder="Optional save comment (shown in history)"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={500}
            disabled={working}
          />
        </div>
      )}

      <DebugConsole screenId={screenId} />
      <ConfirmDialog
        show={confirmRestore}
        title="Restore design version"
        variant="primary"
        confirmLabel="Restore"
        busy={busy === 'saving'}
        onConfirm={restore}
        onCancel={() => setConfirmRestore(false)}
      >
        Version {viewing?.versionNo} will be saved as a new version {versionNo + 1}. Existing history is not changed.
      </ConfirmDialog>
      <LoadingOverlay show={busy === 'saving'} title="Saving design..." message="Validating and saving a new design version." />
    </>
  );
}
