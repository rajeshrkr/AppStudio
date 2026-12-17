import { useEffect, useMemo, useState } from 'react';
import { rolesApi } from './roleService';
import PageHeader from '../../shared/components/layout/PageHeader';

const initial = { userName: '', displayName: '', password: '', role: 'Developer' };

/** Admin UI only: API calls and payload are unchanged. */
export default function RoleAdminPage() {
  const [form, setForm] = useState(initial);
  const [users, setUsers] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');
  const [showCreate, setShowCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);

  const refresh = async () => {
    setLoading(true);
    try { const r = await rolesApi.users(); setUsers(r.items || []); }
    catch (e) { setError(e.message); }
    finally { setLoading(false); }
  };
  useEffect(() => { refresh(); }, []);
  const filtered = useMemo(() => users.filter(u => {
    const q = query.trim().toLowerCase();
    return (roleFilter === 'All' || u.RoleName === roleFilter) &&
      (!q || [u.UserID, u.UserName, u.DisplayName, u.RoleName].some(x => String(x ?? '').toLowerCase().includes(q)));
  }), [users, query, roleFilter]);
  const close = () => { if (!busy) { setShowCreate(false); setForm(initial); } };
  const submit = async e => {
    e.preventDefault(); setError(''); setMessage(''); setBusy(true);
    try { await rolesApi.createUser(form); setForm(initial); setShowCreate(false); setMessage('User created.'); await refresh(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  return <div className="container-fluid py-2 admin-compact-page">
    <PageHeader breadcrumbs={[{ label: 'Users' }]} title="User Management" subtitle="Manage Studio users and roles"
      actions={<><button className="btn btn-outline-secondary btn-sm" type="button" onClick={refresh} disabled={loading}><i className="bi bi-arrow-clockwise me-1" aria-hidden="true" />Refresh</button><button className="btn btn-primary btn-sm" type="button" onClick={() => { setError(''); setShowCreate(true); }}><i className="bi bi-plus-lg me-1" aria-hidden="true" />Create user</button></>} />
    {error && <div className="alert alert-danger py-2" role="alert">{error}</div>}
    {message && <div className="alert alert-success py-2" role="status">{message}</div>}
    <div className="surface-card p-2 mb-2"><div className="row g-2 align-items-center">
      <div className="col-md-6"><input className="form-control form-control-sm" aria-label="Search users" placeholder="Search user, display name, role or ID" value={query} onChange={e => setQuery(e.target.value)}/></div>
      <div className="col-md-3"><select className="form-select form-select-sm" aria-label="Filter role" value={roleFilter} onChange={e => setRoleFilter(e.target.value)}>{['All','Admin','Project Manager','Developer'].map(r => <option key={r}>{r}</option>)}</select></div>
      <div className="col-md-3 text-md-end text-muted small">{filtered.length} of {users.length} users</div>
    </div></div>
    <div className="surface-card"><div className="table-responsive admin-compact-table"><table className="table table-sm table-hover align-middle mb-0"><thead><tr><th>User ID</th><th>User</th><th>Display Name</th><th>Role</th><th>Status</th></tr></thead><tbody>
      {filtered.map(u => <tr key={u.UserID}><td className="text-muted">{u.UserID}</td><td className="fw-semibold">{u.UserName}</td><td>{u.DisplayName}</td><td>{u.RoleName}</td><td><span className={`badge ${u.IsActive ? 'bg-success-subtle text-success-emphasis' : 'bg-secondary-subtle text-secondary-emphasis'}`}>{u.IsActive ? 'Active' : 'Inactive'}</span></td></tr>)}
      {!filtered.length && <tr><td colSpan={5} className="text-center text-muted py-4">{loading ? 'Loading users…' : 'No matching users'}</td></tr>}
    </tbody></table></div></div>
    {showCreate && <div className="admin-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <section className="admin-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-create-user-title">
        <div className="admin-modal-header"><div><h5 id="admin-create-user-title" className="mb-0">Create Studio User</h5><div className="small text-muted">Account details and access role</div></div><button type="button" className="btn-close" aria-label="Close" onClick={close} disabled={busy}/></div>
        <form onSubmit={submit}><div className="admin-modal-body"><div className="row g-3">
          {[['userName','User name'],['displayName','Display name'],['password','Password']].map(([key,label]) => <div className="col-md-6" key={key}><label className="form-label" htmlFor={`create-${key}`}>{label}</label><input id={`create-${key}`} className="form-control" type={key === 'password' ? 'password' : 'text'} required minLength={key === 'password' ? 8 : 2} value={form[key]} onChange={e => setForm(v => ({ ...v, [key]: e.target.value }))}/></div>)}
          <div className="col-md-6"><label className="form-label" htmlFor="create-role">Role</label><select id="create-role" className="form-select" value={form.role} onChange={e => setForm(v => ({ ...v, role: e.target.value }))}>{['Admin','Project Manager','Developer'].map(x => <option key={x}>{x}</option>)}</select></div>
        </div></div><div className="admin-modal-footer"><button className="btn btn-outline-secondary" type="button" onClick={close} disabled={busy}>Cancel</button><button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create User'}</button></div></form>
      </section>
    </div>}
  </div>;
}
