import { useState } from 'react';
import { projectService } from '../projectService';

const ENVS = [
  ['apiBaseUrlDev', 'Development', 'http://192.168.1.10:4000'],
  ['apiBaseUrlTest', 'Testing', 'https://test-api.example.com'],
  ['apiBaseUrlProd', 'Production', 'https://api.example.com'],
];
const VALID = /^https?:\/\/[^\s/?#@]+(:\d+)?(\/[^\s?#]*)?$/;

export default function ProjectApiSettingsTab({ project, onSaved }) {
  const values = project.settings || {};
  const [form, setForm] = useState(() => Object.fromEntries(ENVS.map(([k]) => [k, values[k] || ''])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function save(e) {
    e.preventDefault();
    setError(''); setSuccess('');
    for (const [key, label] of ENVS) {
      const value = form[key].trim();
      if (value && (!VALID.test(value) || (key === 'apiBaseUrlProd' && !value.startsWith('https://')))) {
        setError(`${label}: enter a valid ${key === 'apiBaseUrlProd' ? 'HTTPS' : 'HTTP(S)'} URL without credentials or query parameters.`);
        return;
      }
    }
    setBusy(true);
    try {
      await projectService.updateApiEndpoints(project.projectId,
        Object.fromEntries(ENVS.map(([key]) => [key, form[key].trim() || null])));
      setSuccess('Project API endpoints saved.');
      onSaved();
    } catch (err) { setError(err.message || 'Could not save API settings.'); }
    finally { setBusy(false); }
  }

  return <form onSubmit={save} className="card-section" style={{ maxWidth: 850 }}>
    <h5>Project API Endpoints</h5>
    <p className="text-muted small">These endpoints belong to this project only. The generated mobile app uses the URL for its selected environment. SQL credentials remain on the backend.</p>
    {error && <div className="alert alert-danger" role="alert">{error}</div>}
    {success && <div className="alert alert-success" role="status">{success}</div>}
    {ENVS.map(([key, label, placeholder]) => <div className="mb-3" key={key}>
      <label className="form-label" htmlFor={key}>{label} API Base URL</label>
      <input id={key} type="url" className="form-control" maxLength={400} placeholder={placeholder}
        value={form[key]} onChange={e => setForm(old => ({ ...old, [key]: e.target.value }))} />
    </div>)}
    <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save API Endpoints'}</button>
  </form>;
}
