import ProjectApiEndpointsPage from '../../apiEndpoints/ProjectApiEndpointsPage';
import ProjectDevicePermissions from './ProjectDevicePermissions';
import ProjectAppTheme from './ProjectAppTheme';
import ProjectAppVariables from './ProjectAppVariables';
import { useEffect, useState } from 'react';
import { http } from '../../../shared/api/httpClient';
import { projectService } from '../projectService';
import { useToast } from '../../../shared/components/feedback/ToastContext';
import FormField from '../../../shared/components/form/FormField';
import ErrorAlert from '../../../shared/components/feedback/ErrorAlert';

const FIELDS = ['appDisplayName', 'expoSlug', 'androidPackage', 'themePrimaryColor'];
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const PACKAGE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
const BASE_URL = /^https?:\/\/[^\s/?#@]+(:\d+)?(\/[^\s?#]*)?$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;

function validate(form) {
  const e = {};
  if (form.expoSlug && !SLUG.test(form.expoSlug)) e.expoSlug = 'Use lowercase letters, digits and hyphens, e.g. "field-service".';
  if (form.androidPackage && !PACKAGE.test(form.androidPackage)) e.androidPackage = 'Use reverse-domain format, e.g. com.company.app.';
  if (form.apiBaseUrlDev && !BASE_URL.test(form.apiBaseUrlDev)) e.apiBaseUrlDev = 'Use http(s)://host[:port][/path] without credentials.';
  if (form.apiBaseUrlTest && !BASE_URL.test(form.apiBaseUrlTest)) e.apiBaseUrlTest = 'Use http(s)://host[:port][/path] without credentials.';
  if (form.apiBaseUrlProd && (!BASE_URL.test(form.apiBaseUrlProd) || !form.apiBaseUrlProd.startsWith('https://'))) e.apiBaseUrlProd = 'Production requires HTTPS.';
  if (form.themePrimaryColor && !COLOR.test(form.themePrimaryColor)) e.themePrimaryColor = 'Use a #RRGGBB colour.';
  return e;
}

const EMPTY_SQL = {dataSourceName:'',server:'',port:1433,database:'',user:'',password:'',encrypt:true,trustServerCertificate:false};
function SqlServerSettings({ projectId }) {
  const [existing,setExisting] = useState([]);
  const [form,setForm] = useState({...EMPTY_SQL});
  const [open,setOpen] = useState(false);
  const [editing,setEditing] = useState(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [error,setError] = useState('');
  const load = async () => { const r=await http.get(`/project-sql-objects/${projectId}/connections`);setExisting(r.items||[]); };
  useEffect(()=>{let alive=true;http.get(`/project-sql-objects/${projectId}/connections`).then(r=>{if(alive)setExisting(r.items||[]);}).catch(e=>{if(alive)setError(e.message);});return ()=>{alive=false;};},[projectId]);
  const reset = () => {setForm({...EMPTY_SQL});setEditing(null);setError('');setMessage('');};
  const beginAdd = () => {reset();setOpen(true);};
  const beginEdit = c => {
    setForm({dataSourceName:c.DataSourceName,server:c.ServerName,port:c.PortNumber||1433,database:c.DatabaseName,user:c.LoginName,password:'',encrypt:!!c.EncryptConnection,trustServerCertificate:!!c.TrustServerCertificate});
    setEditing(c.ConnectionID);setError('');setMessage('');setOpen(true);
  };
  const run=async(action)=>{
    setBusy(true);setError('');setMessage('');
    try {
      if(action==='test') {await http.post(`/project-sql-objects/${projectId}/connections/test`,form);setMessage('Connection successful.');}
      else {
        if(editing) await http.put(`/project-sql-objects/${projectId}/connections/${editing}`,form);
        else await http.post(`/project-sql-objects/${projectId}/connections`,form);
        await load();reset();setOpen(false);setMessage('SQL connection saved.');
      }
    } catch(e){setError(e.message);}finally{setBusy(false);}
  };
  const remove=async c=>{
    if(!window.confirm(`Remove connection "${c.DataSourceName}"? This is blocked if any stored procedure or operation uses it.`))return;
    setBusy(true);setError('');setMessage('');
    try {await http.delete(`/project-sql-objects/${projectId}/connections/${c.ConnectionID}`);await load();if(editing===c.ConnectionID){reset();setOpen(false);}setMessage('Connection removed.');}
    catch(e){setError(e.message);}finally{setBusy(false);}
  };
  const valid=!!(form.dataSourceName.trim()&&form.server.trim()&&form.database.trim()&&form.user.trim()&&form.password&&Number(form.port)>0);
  return <section className="card card-body mt-3 settings-section">
    <div className="d-flex align-items-center justify-content-between flex-wrap gap-2">
      <h5 className="mb-0"><i className="bi bi-database-lock me-2"/>SQL Server Configuration</h5>
      <button type="button" className="btn btn-sm btn-outline-primary" onClick={()=>open?(setOpen(false),reset()):beginAdd()}><i className={`bi bi-${open?'chevron-up':'plus-lg'} me-1`}/>{open?'Hide Form':'Add Connection'}</button>
    </div>
    <p className="small text-muted mt-2">Saved project SQL connections. Credentials stay on the backend. Use Allowed Stored Procedures to discover and map procedures.</p>
    {error&&<div role="alert" className="alert alert-danger py-2">{error}</div>}{message&&<div role="status" className="alert alert-success py-2">{message}</div>}
    <h6 className="mt-2">Saved Connections <span className="badge bg-secondary">{existing.length}</span></h6>
    <div className="table-responsive" style={{maxHeight:260,overflowY:'auto'}}><table className="table table-sm table-hover align-middle">
      <thead><tr><th>Name</th><th>Server</th><th>Database</th><th>Port</th><th>Status</th><th className="text-end">Actions</th></tr></thead>
      <tbody>{existing.length?existing.map(c=><tr key={c.ConnectionID}><td>{c.DataSourceName}</td><td>{c.ServerName}</td><td>{c.DatabaseName}</td><td>{c.PortNumber}</td><td><span className={`badge ${c.IsActive?'bg-success':'bg-secondary'}`}>{c.IsActive?'Active':'Inactive'}</span></td><td className="text-end text-nowrap"><button type="button" className="btn btn-sm btn-outline-primary me-2" disabled={busy} onClick={()=>beginEdit(c)}><i className="bi bi-pencil me-1"/>Edit</button><button type="button" className="btn btn-sm btn-outline-danger" disabled={busy} onClick={()=>remove(c)}><i className="bi bi-trash me-1"/>Remove</button></td></tr>):<tr><td colSpan="6" className="text-muted text-center py-3">No saved connections. Select Add Connection.</td></tr>}</tbody>
    </table></div>
    {open&&<div className="border rounded p-3 mt-2">
      <div className="d-flex justify-content-between align-items-center"><h6>{editing?'Edit Connection':'New Connection'}</h6><button type="button" className="btn btn-sm btn-outline-secondary" onClick={reset}>Clear</button></div>
      <div className="row g-2">{[['dataSourceName','Connection Name'],['server','SQL Server / Instance'],['database','Database'],['port','Port'],['user','SQL Username'],['password','SQL Password']].map(([k,label])=><div className="col-md-6" key={k}><label className="form-label" htmlFor={`sql-${k}`}>{label}</label><input id={`sql-${k}`} className="form-control" type={k==='password'?'password':k==='port'?'number':'text'} autoComplete={k==='password'?'new-password':'off'} placeholder={k==='password'&&editing?'Enter new password to update':''} value={form[k]} onChange={e=>setForm(f=>({...f,[k]:k==='port'?Number(e.target.value):e.target.value}))}/></div>)}</div>
      <div className="d-flex gap-3 my-3 flex-wrap"><label><input type="checkbox" checked={form.encrypt} onChange={e=>setForm(f=>({...f,encrypt:e.target.checked}))}/> Encrypt connection</label><label><input type="checkbox" checked={form.trustServerCertificate} onChange={e=>setForm(f=>({...f,trustServerCertificate:e.target.checked}))}/> Trust server certificate</label></div>
      <div className="d-flex gap-2 flex-wrap"><button type="button" className="btn btn-outline-primary" disabled={busy||!valid} onClick={()=>run('test')}>Test Connection</button><button type="button" className="btn btn-primary" disabled={busy||!valid} onClick={()=>run('save')}>{editing?'Update Connection':'Save Connection'}</button><button type="button" className="btn btn-outline-secondary" onClick={()=>{setOpen(false);reset();}}>Cancel</button></div>
      {editing&&<div className="small text-muted mt-2">Enter the SQL password to verify and update this connection. Saved passwords are never displayed.</div>}
    </div>}
  </section>;
}

/** Generated-app settings (FR-SET-003). Empty fields fall back to defaults at export, with a warning. */
export default function ProjectSettingsTab({ project, onSaved }) {
  const toast = useToast();
  const initial = Object.fromEntries(FIELDS.map((f) => [f, (project.settings && project.settings[f]) || '']));
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const dirty = FIELDS.some((f) => form[f] !== initial[f]);

  const update = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value.trim() === '' ? '' : e.target.value }));
    setErrors((er) => ({ ...er, [field]: undefined }));
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    const next = validate(form);
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    setSaveError(null);
    try {
      await projectService.updateSettings(project.projectId, { ...Object.fromEntries(FIELDS.map((f) => [f, form[f].trim() || null])), apiBaseUrlDev: project.settings?.apiBaseUrlDev || null, apiBaseUrlTest: project.settings?.apiBaseUrlTest || null, apiBaseUrlProd: project.settings?.apiBaseUrlProd || null });
      toast.success('App settings saved.');
      onSaved();
    } catch (err) {
      setErrors(err.fieldErrors || {});
      setSaveError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div><form className="card card-body settings-section" onSubmit={onSubmit} noValidate>
      <p className="small text-muted mt-0">Used when exporting the Expo project. These values are not secret; never put credentials in a URL.</p>
      <ErrorAlert error={saveError} title="Settings not saved" onDismiss={() => setSaveError(null)} />
      <fieldset disabled={saving}>
        <div className="row">
          <div className="col-md-6">
            <FormField
              id="appDisplayName"
              label="App display name"
              placeholder={project.projectName}
              value={form.appDisplayName}
              onChange={update('appDisplayName')}
              error={errors.appDisplayName}
              maxLength={100}
              help="Shown under the app icon. Defaults to the project name."
            />
          </div>
          <div className="col-md-6">
            <FormField
              id="expoSlug"
              label="Expo slug"
              placeholder="field-service"
              value={form.expoSlug}
              onChange={update('expoSlug')}
              error={errors.expoSlug}
              maxLength={100}
              help="Lowercase, hyphenated. Also used for the ZIP name."
            />
          </div>
          <div className="col-md-6">
            <FormField
              id="androidPackage"
              label="Android package"
              placeholder="com.company.fieldservice"
              value={form.androidPackage}
              onChange={update('androidPackage')}
              error={errors.androidPackage}
              maxLength={150}
              help="Permanent app identity on Android. Set before distributing an APK."
            />
          </div>
          <div className="col-md-6">
            <div className="mb-3">
              <label htmlFor="themePrimaryColor" className="form-label">
                Theme primary colour
              </label>
              <div className="input-group">
                <input
                  type="color"
                  className="form-control form-control-color"
                  value={COLOR.test(form.themePrimaryColor) ? form.themePrimaryColor : '#1a5fd0'}
                  onChange={update('themePrimaryColor')}
                  aria-label="Pick colour"
                  style={{ maxWidth: 56 }}
                />
                <input
                  id="themePrimaryColor"
                  className={`form-control ${errors.themePrimaryColor ? 'is-invalid' : ''}`}
                  placeholder="#1a5fd0"
                  value={form.themePrimaryColor}
                  onChange={update('themePrimaryColor')}
                  maxLength={7}
                />
              </div>
              {errors.themePrimaryColor && <div className="invalid-feedback d-block">{errors.themePrimaryColor}</div>}
            </div>
          </div>
        </div>
      </fieldset>
      <div className="form-actions">
        <button
          type="button"
          className="btn btn-light-cancel"
          onClick={() => {
            setForm(initial);
            setErrors({});
          }}
          disabled={saving || !dirty}
        >
          Reset
        </button>
        <button type="submit" className="btn btn-primary" disabled={saving || !dirty}>
          {saving && <span className="spinner-border spinner-border-sm me-1" aria-hidden="true" />}Save Settings
        </button>
      </div>
    </form><section className="card card-body mt-3 settings-section"><h5><i className="bi bi-images me-2" aria-hidden="true"/>Assets</h5><p className="small text-muted mb-2">Icons, logos and pictures for the app are managed in Data &gt; Assets (stored as WebP in fixed sizes).</p><a className="btn btn-sm btn-outline-primary align-self-start" href={`/assets?projectId=${project.projectId}`}>Open Assets</a></section><ProjectAppTheme projectId={project.projectId} project={project}/><ProjectAppVariables projectId={project.projectId}/><SqlServerSettings projectId={project.projectId}/><section className="mt-4"><ProjectApiEndpointsPage fixedProjectId={project.projectId}/></section><ProjectDevicePermissions projectId={project.projectId}/></div>
  );
}
