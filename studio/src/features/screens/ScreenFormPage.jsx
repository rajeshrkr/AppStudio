import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { screenService } from './screenService';
import { projectService } from '../projects/projectService';
import { useApiQuery } from '../../shared/hooks/useApiQuery';
import { useToast } from '../../shared/components/feedback/ToastContext';
import PageHeader from '../../shared/components/layout/PageHeader';
import ProjectResourcePicker from '../screenDesigner/properties/ProjectResourcePicker';
import { resourceUrl, useResourceVersion } from '@app-template/services/resources';
import FormField from '../../shared/components/form/FormField';
import ErrorAlert from '../../shared/components/feedback/ErrorAlert';
import LoadingOverlay, { InlineLoading } from '../../shared/components/feedback/LoadingOverlay';
import { SCREEN_TYPE_OPTIONS, STATUS_OPTIONS } from '../../shared/utils/format';

const NAME_MAX = 150;
const DESCRIPTION_MAX = 1000;

function validate(form) {
  const errors = {};
  const name = form.screenName.trim();
  if (!name) errors.screenName = 'Screen name is required.';
  else if (name.length > NAME_MAX) errors.screenName = `Screen name must be ${NAME_MAX} characters or fewer.`;
  if (form.description.length > DESCRIPTION_MAX) errors.description = `Description must be ${DESCRIPTION_MAX} characters or fewer.`;
  if (!SCREEN_TYPE_OPTIONS.includes(form.screenType)) errors.screenType = 'Select a screen type.';
  if (!STATUS_OPTIONS.includes(form.status)) errors.status = 'Select a status.';
  return errors;
}

export default function ScreenFormPage() {
  const { projectId, screenId } = useParams();
  useResourceVersion(); // the logo preview (a project asset) appears when the assets are loaded
  const isEdit = Boolean(screenId);
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({ screenName: '', description: '', screenType: 'Screen', status: 'Active', isAppStartScreen: false, landingConfig: { logoUri: '', slogan: '', backgroundColor: '#153B78', logoAnimation: 'zoom', sloganAnimation: 'fade', durationSeconds: 3, nextScreenId: null } });
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);

  const project = useApiQuery((signal) => projectService.get(projectId, signal), [projectId]);
  const siblingScreens = useApiQuery((signal) => screenService.listForProject(projectId, { page: 1, pageSize: 500 }, signal), [projectId]);
  const existing = useApiQuery((signal) => screenService.get(screenId, signal), [screenId], { enabled: isEdit });

  useEffect(() => {
    if (existing.data) {
      const s = existing.data;
      setForm({ screenName: s.screenName, description: s.description || '', screenType: s.screenType, status: s.status, isAppStartScreen: s.isAppStartScreen || false, landingConfig: s.landingConfig || { logoUri: '', slogan: '', backgroundColor: '#153B78', logoAnimation: 'zoom', sloganAnimation: 'fade', durationSeconds: 3, nextScreenId: null } });
    }
  }, [existing.data]);

  const update = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
    setErrors((er) => ({ ...er, [field]: undefined }));
  };

  const listPath = `/projects/${projectId}/screens`;
  const onSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = validate(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSaving(true);
    setSaveError(null);
    const body = { screenName: form.screenName.trim(), description: form.description.trim() || null, screenType: form.screenType, status: form.status, isAppStartScreen: form.isAppStartScreen, landingConfig: form.screenType === 'AnimatedLanding' ? form.landingConfig : null };
    try {
      const saved = isEdit
        ? await screenService.update(screenId, { ...body, rowVersion: existing.data.rowVersion })
        : await screenService.create(projectId, body);
      toast.success(isEdit ? 'Screen updated.' : `Screen "${saved.screenName}" created (ID ${saved.screenId}).`);
      navigate(listPath, { replace: true });
    } catch (err) {
      setErrors(err.fieldErrors || {});
      setSaveError(err);
      setSaving(false);
    }
  };

  const projectName = project.data?.projectName || `Project ${projectId}`;
  const breadcrumbs = [
    { label: 'Projects', to: '/projects' },
    { label: projectName, to: `/projects/${projectId}` },
    { label: 'Screens', to: listPath },
    { label: isEdit ? existing.data?.screenName || 'Edit Screen' : 'New Screen' },
  ];
  const loadError = project.error || existing.error;
  const notReady = (isEdit && !existing.data) || !project.data;

  return (
    <>
      <PageHeader
        breadcrumbs={breadcrumbs}
        title={isEdit ? 'Edit Screen' : 'Create Screen'}
        subtitle={isEdit ? `Update screen ID ${screenId} in ${projectName}` : `Create a new screen for ${projectName}`}
      />
      <ErrorAlert
        error={loadError}
        title="Could not load data"
        onRetry={() => {
          project.reload();
          if (isEdit) existing.reload();
        }}
        retrying={project.loading || existing.loading}
      />

      <div className="surface-card form-card">
        <div className="card-section">
          {notReady && !loadError ? (
            <InlineLoading text="Loading..." />
          ) : (
            <form onSubmit={onSubmit} noValidate>
              <ErrorAlert error={saveError} title={saveError?.status === 409 ? 'Conflict' : 'Save failed'} onDismiss={() => setSaveError(null)} />
              <fieldset disabled={saving || notReady}>
                <FormField
                  id="screenName"
                  label="Screen Name"
                  required
                  placeholder="Enter screen name"
                  value={form.screenName}
                  onChange={update('screenName')}
                  error={errors.screenName}
                  maxLength={NAME_MAX}
                  autoFocus
                />
                <FormField
                  id="description"
                  label="Description"
                  as="textarea"
                  rows={3}
                  placeholder="Enter screen description"
                  value={form.description}
                  onChange={update('description')}
                  error={errors.description}
                  maxLength={DESCRIPTION_MAX}
                />
                <div className="row">
                  <div className="col-sm-6">
                    <FormField
                      id="screenType"
                      label="Screen Type"
                      required
                      as="select"
                      options={SCREEN_TYPE_OPTIONS}
                      value={form.screenType}
                      onChange={update('screenType')}
                      error={errors.screenType}
                    />
                  </div>
                  <div className="col-sm-6">
                    <FormField
                      id="status"
                      label="Status"
                      required
                      as="select"
                      options={STATUS_OPTIONS}
                      value={form.status}
                      onChange={update('status')}
                      error={errors.status}
                    />
                  </div>
                </div>
                <div className="form-check mb-2">
                  <input className="form-check-input" type="checkbox" id="isAppStartScreen" checked={form.isAppStartScreen} onChange={e => setForm(f => ({...f, isAppStartScreen: e.target.checked}))} />
                  <label className="form-check-label" htmlFor="isAppStartScreen">Set as App Start Screen</label>
                </div>
                {form.screenType === 'AnimatedLanding' && <div className="border rounded p-3 mb-3">
                  <h6>Animated Landing Screen</h6>
                  <div className="row g-2">
                    <div className="col-md-6"><label className="form-label" htmlFor="landing-logo">Logo (Project Resources)</label><div id="landing-logo"><ProjectResourcePicker value={form.landingConfig.logoUri} label="Logo" categories={['logo','icon','image']} onSelect={v=>setForm(f=>({...f,landingConfig:{...f.landingConfig,logoUri:v||''}}))} /></div></div>
                    <div className="col-md-6"><label className="form-label">Slogan</label><input className="form-control" maxLength={200} value={form.landingConfig.slogan} onChange={e=>setForm(f=>({...f,landingConfig:{...f.landingConfig,slogan:e.target.value}}))}/></div>
                    <div className="col-md-3"><label className="form-label">Background</label><input className="form-control form-control-color" type="color" value={form.landingConfig.backgroundColor} onChange={e=>setForm(f=>({...f,landingConfig:{...f.landingConfig,backgroundColor:e.target.value}}))}/></div>
                    <div className="col-md-3"><label className="form-label">Logo Animation</label><select className="form-select" value={form.landingConfig.logoAnimation} onChange={e=>setForm(f=>({...f,landingConfig:{...f.landingConfig,logoAnimation:e.target.value}}))}>{['fade','zoom','pulse','bounce'].map(x=><option key={x}>{x}</option>)}</select></div>
                    <div className="col-md-3"><label className="form-label">Slogan Animation</label><select className="form-select" value={form.landingConfig.sloganAnimation} onChange={e=>setForm(f=>({...f,landingConfig:{...f.landingConfig,sloganAnimation:e.target.value}}))}><option value="fade">fade</option><option value="slide">slide</option></select></div>
                    <div className="col-md-3"><label className="form-label">Display Seconds</label><input type="number" className="form-control" min="1" max="10" value={form.landingConfig.durationSeconds} onChange={e=>setForm(f=>({...f,landingConfig:{...f.landingConfig,durationSeconds:Number(e.target.value)}}))}/></div>
                  </div>
                  <div className="mt-2">
                    <label className="form-label">Next Screen (after animation)</label>
                    <select className="form-select form-select-sm" value={form.landingConfig.nextScreenId ?? ''} onChange={e => setForm(f => ({...f, landingConfig: {...f.landingConfig, nextScreenId: e.target.value ? Number(e.target.value) : null}}))}>
                      <option value="">Select next screen</option>
                      {(siblingScreens.data?.items || siblingScreens.data?.rows || siblingScreens.data?.data || []).filter(s => String(s.screenId) !== String(screenId) && s.screenType !== 'AnimatedLanding' && s.status === 'Active').map(s => <option key={s.screenId} value={s.screenId}>{s.screenName}</option>)}
                    </select>
                    <div className="form-text">After the configured duration, the app replaces the splash with this screen.</div>
                  </div>
                  <div className="mt-2">
                    <label className="form-label">Navigation after animation</label>
                    <select className="form-select form-select-sm" value={form.landingConfig.navigationMode || 'fixed'} onChange={e=>setForm(f=>({...f,landingConfig:{...f.landingConfig,navigationMode:e.target.value}}))}>
                      <option value="fixed">Fixed next screen</option>
                      <option value="auth">Conditional: Login / Dashboard</option>
                    </select>
                  </div>
                  {(form.landingConfig.navigationMode || 'fixed') === 'auth' && <div className="row g-2 mt-1">
                    {[['loginScreenId','Login Screen'],['dashboardScreenId','Dashboard Screen']].map(([key,label])=><div className="col-md-6" key={key}>
                      <label className="form-label">{label}</label>
                      <select className="form-select form-select-sm" value={form.landingConfig[key] ?? ''} onChange={e=>setForm(f=>({...f,landingConfig:{...f.landingConfig,[key]:e.target.value ? Number(e.target.value):null}}))}>
                        <option value="">Select screen</option>
                        {(siblingScreens.data?.items || siblingScreens.data?.rows || siblingScreens.data?.data || []).filter(s=>String(s.screenId)!==String(screenId) && s.screenType!=='AnimatedLanding' && s.status==='Active').map(s=><option key={s.screenId} value={s.screenId}>{s.screenName}</option>)}
                      </select>
                    </div>)}
                    <div className="form-text">Authentication is checked using the generated app&apos;s secure session token. Server-side session validation must be implemented by the project&apos;s authentication API.</div>
                  </div>}
                  <div className="mt-3 rounded text-center p-4" style={{background:form.landingConfig.backgroundColor,color:'#fff',minHeight:180}}>
                    {form.landingConfig.logoUri && (resourceUrl(String(form.landingConfig.logoUri).replace(/^resource:/,''))||/^https:/.test(form.landingConfig.logoUri)) ? <img alt="Logo preview" src={resourceUrl(String(form.landingConfig.logoUri).replace(/^resource:/,''))||form.landingConfig.logoUri} style={{maxHeight:70,maxWidth:160}}/> : <div className="fs-3 fw-bold">LOGO</div>}
                    <div className="mt-2">{form.landingConfig.slogan || 'Your slogan here'}</div>
                    <small className="opacity-75">Static design preview · animation settings saved</small>
                  </div>
                </div>}
              </fieldset>
              <div className="form-actions">
                <button type="button" className="btn btn-light-cancel" onClick={() => navigate(listPath)} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving || notReady}>
                  {saving && <span className="spinner-border spinner-border-sm me-1" aria-hidden="true" />}
                  Save Screen
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
      <LoadingOverlay show={saving} title="Saving..." />
    </>
  );
}
