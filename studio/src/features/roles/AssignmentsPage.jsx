import { useEffect, useState } from 'react';
import { rolesApi } from './roleService';
import { projectService } from '../projects/projectService';
import { useAuth } from '../../shared/auth/AuthContext';
import { http } from '../../shared/api/httpClient';
import PageHeader from '../../shared/components/layout/PageHeader';

export default function AssignmentsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const [projects, setProjects] = useState([]);
  const [users, setUsers] = useState([]);
  const [projectId, setProjectId] = useState('');
  const [userId, setUserId] = useState('');
  const [screenId, setScreenId] = useState('');
  const [assigned, setAssigned] = useState([]);
  const [screens, setScreens] = useState([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        // Fetch all accessible projects, rather than only the first page.
        const items = [];
        for (let page = 1; page <= 100; page++) {
          const result = await projectService.list({ page, pageSize: 100 });
          items.push(...(result.items || []));
          if ((result.items || []).length < 100 || (result.total != null && items.length >= result.total)) break;
        }
        // Admin picks a Project Manager from all users; a Project Manager picks a Developer by name.
        const people = isAdmin ? await rolesApi.users() : await rolesApi.developers();
        if (active) { setProjects(items); setUsers(people.items || []); }
      } catch (e) { if (active) setError(e.message); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [isAdmin]);

  const loadAssigned = (pid) => (isAdmin ? rolesApi.projectManagers(pid) : rolesApi.projectDevelopers(pid)).then((result) => result.items || []);
  useEffect(() => {
    setScreenId('');
    if (!projectId) { setAssigned([]); setScreens([]); return; }
    let active = true;
    loadAssigned(projectId).then(items => { if (active) setAssigned(items); }).catch(e => { if (active) setError(e.message); });
    if (!isAdmin)
      http.get(`/projects/${projectId}/screens`, { params: { pageSize: 200 } })
        .then(r => { if (active) setScreens(r.items || []); })
        .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, projectId]);

  const submit = async () => {
    setError(''); setMessage('');
    if (!projectId || !userId) return setError('Select a project and a user.');
    setBusy(true);
    try {
      if (isAdmin) {
        await rolesApi.assignManager(projectId, Number(userId));
        const result = await rolesApi.projectManagers(projectId);
        setAssigned(result.items || []);
        setMessage('Project Manager assigned successfully.');
      } else {
        await rolesApi.assignDeveloper(projectId, Number(userId));
        setAssigned(await loadAssigned(projectId));
        setMessage('Developer assigned to the project.');
      }
      if (isAdmin) setUserId('');
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const assignScreen = async () => {
    setError(''); setMessage('');
    if (!screenId || !userId) return setError('Select a developer and a screen.');
    setBusy(true);
    try { await rolesApi.assignScreen(screenId, Number(userId)); setMessage('Developer assigned to the screen.'); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const managers = users.filter(u => u.RoleName === 'Project Manager' && (u.IsActive === true || u.IsActive === 1));
  const displayName = u => (u.DisplayName && u.DisplayName !== u.UserName ? `${u.DisplayName} (${u.UserName})` : u.UserName);
  const projectHasDeveloper = assigned.some(a => Number(a.UserID) === Number(userId));
  return <div className="container-fluid py-2">
    <PageHeader
      breadcrumbs={[{ label: isAdmin ? 'Assign Project' : 'Assignments' }]}
      title={isAdmin ? 'Assign Project' : 'Developer Assignments'}
      subtitle={isAdmin ? 'Assign an existing project to a Project Manager.' : 'Give developers access to a project, and optionally to specific screens.'}
    />
    {error && <div className="alert alert-danger" role="alert">{error}</div>}
    {message && <div className="alert alert-success" role="status">{message}</div>}
    <div className="card card-body">
      {loading ? <p className="text-muted mb-0">Loading projects and users...</p> : <>
        <div className="row g-3">
          <div className="col-md-6">
            <label className="form-label" htmlFor="assign-project">Project</label>
            <select id="assign-project" className="form-select" value={projectId} onChange={e => { setProjectId(e.target.value); setError(''); }}>
              <option value="">Select Project</option>
              {projects.map(p => <option key={p.projectId} value={p.projectId}>{p.projectName} ({p.projectId})</option>)}
            </select>
          </div>
          <div className="col-md-6">
            <label className="form-label" htmlFor="assign-user">{isAdmin ? 'Project Manager' : 'Developer'}</label>
            <select id="assign-user" className="form-select" value={userId} onChange={e => setUserId(e.target.value)}>
              <option value="">{isAdmin ? 'Select Project Manager' : users.length ? 'Select developer' : 'No active developers'}</option>
              {(isAdmin ? managers : users).map(u => <option key={u.UserID} value={u.UserID}>{displayName(u)}</option>)}
            </select>
          </div>
        </div>
        <button type="button" className="btn btn-primary mt-3" disabled={busy || !projectId || !userId || (!isAdmin && projectHasDeveloper)} onClick={submit}
          title={!projectId || !userId ? `Select a project and a ${isAdmin ? 'Project Manager' : 'developer'} first` : !isAdmin && projectHasDeveloper ? 'Already assigned to this project' : undefined}>
          {busy ? 'Saving...' : isAdmin ? 'Assign Project Manager' : projectHasDeveloper ? 'Already on this project' : 'Assign to project'}
        </button>
        {isAdmin && projectId && <div className="mt-4">
          <h6>Existing Project Managers</h6>
          {assigned.length ? <ul className="list-group">{assigned.map((a, index) => {
            const person = users.find(u => Number(u.UserID) === Number(a.UserID));
            return <li className="list-group-item" key={a.UserID || index}>{person ? displayName(person) : `User ID: ${a.UserID}`}</li>;
          })}</ul> : <p className="text-muted mb-0">No Project Manager assigned yet.</p>}
        </div>}
        {!isAdmin && projectId && <div className="mt-4">
          <h6>Developers on this project</h6>
          {assigned.length ? <div className="d-flex flex-wrap gap-1 mb-3">{assigned.map((a, index) => {
            const person = users.find(u => Number(u.UserID) === Number(a.UserID));
            return <span className="assign-chip" key={a.UserID || index}><i className="bi bi-person" aria-hidden="true" /> {person ? displayName(person) : `User ${a.UserID}`}</span>;
          })}</div> : <p className="text-muted">No developers assigned yet.</p>}
          <h6>Screen access (optional)</h6>
          <div className="row g-2 align-items-end">
            <div className="col-md-6">
              <label className="form-label" htmlFor="assign-screen">Screen</label>
              <select id="assign-screen" className="form-select" value={screenId} onChange={e => setScreenId(e.target.value)}>
                <option value="">{screens.length ? 'Select screen' : 'This project has no screens yet'}</option>
                {screens.map(sc => <option key={sc.screenId} value={sc.screenId}>{sc.screenName}</option>)}
              </select>
            </div>
            <div className="col-md-6">
              <button type="button" className="btn btn-outline-primary" disabled={busy || !screenId || !userId || !projectHasDeveloper} onClick={assignScreen}
                title={!userId ? 'Select a developer first' : !projectHasDeveloper ? 'Assign the developer to the project first' : !screenId ? 'Select a screen first' : undefined}>
                Assign to screen
              </button>
            </div>
          </div>
          <div className="form-text">A developer must be on the project before they can be given a screen.</div>
        </div>}
      </>}
    </div>
  </div>;
}
