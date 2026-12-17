import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../shared/auth/AuthContext";
import PageHeader from "../../shared/components/layout/PageHeader";
import StatusBadge from "../../shared/components/data/StatusBadge";
import ErrorAlert from "../../shared/components/feedback/ErrorAlert";
import { externalAppService } from "./externalAppService";

const EMPTY = {
  appName: "",
  androidPackage: "",
  description: "",
  isActive: true,
  managerIds: [],
};

/** Admin: register an app (name, Android package) and the Project Managers who upload its versions. */
function AppForm({ initial, managers, onSaved, onCancel }) {
  const [form, setForm] = useState(initial || EMPTY);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const toggle = (id) =>
    set(
      "managerIds",
      form.managerIds.includes(id)
        ? form.managerIds.filter((x) => x !== id)
        : [...form.managerIds, id],
    );
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { ...form, description: form.description || null };
      if (initial?.id) await externalAppService.update(initial.id, body);
      else await externalAppService.create(body);
      onSaved();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="card card-body mb-3"
      onSubmit={save}
      aria-label={initial?.id ? "Change external app" : "Register external app"}
    >
      <h6 className="mb-3">
        {initial?.id
          ? `Change "${initial.appName}"`
          : "Register an external app"}
      </h6>
      <ErrorAlert
        error={error}
        title="The app was not saved"
        onDismiss={() => setError(null)}
      />
      <div className="row g-2">
        <div className="col-md-4">
          <label className="form-label" htmlFor="xa-name">
            App name
          </label>
          <input
            id="xa-name"
            className="form-control"
            required
            maxLength={120}
            value={form.appName}
            onChange={(e) => set("appName", e.target.value)}
            placeholder="e.g. Field Sales"
          />
        </div>
        <div className="col-md-4">
          <label className="form-label" htmlFor="xa-pkg">
            Android package
          </label>
          <input
            id="xa-pkg"
            className="form-control"
            required
            maxLength={200}
            value={form.androidPackage}
            onChange={(e) => set("androidPackage", e.target.value.trim())}
            placeholder="com.company.fieldsales"
          />
          <div className="form-text">
            Must match android.package in the app&apos;s config.
          </div>
        </div>
        <div className="col-md-4">
          <label className="form-label" htmlFor="xa-desc">
            Description
          </label>
          <input
            id="xa-desc"
            className="form-control"
            maxLength={500}
            value={form.description || ""}
            onChange={(e) => set("description", e.target.value)}
          />
        </div>
      </div>
      <fieldset className="mt-3">
        <legend className="form-label fs-6">
          Project Managers (they upload versions and request builds)
        </legend>
        <div className="d-flex flex-wrap gap-3">
          {managers.map((m) => (
            <label key={m.UserID} className="form-check">
              <input
                type="checkbox"
                className="form-check-input"
                checked={form.managerIds.includes(m.UserID)}
                onChange={() => toggle(m.UserID)}
              />
              <span className="form-check-label">
                {m.DisplayName || m.UserName}
              </span>
            </label>
          ))}
          {!managers.length && (
            <span className="text-muted small">
              No active Project Managers.
            </span>
          )}
        </div>
      </fieldset>
      {initial?.id && (
        <label className="form-check mt-2">
          <input
            type="checkbox"
            className="form-check-input"
            checked={form.isActive}
            onChange={(e) => set("isActive", e.target.checked)}
          />
          <span className="form-check-label">
            Active (inactive apps take no new uploads)
          </span>
        </label>
      )}
      <div className="d-flex gap-2 mt-3">
        <button
          type="submit"
          className="btn btn-primary"
          disabled={busy || !form.managerIds.length}
        >
          {busy ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          className="btn btn-outline-secondary"
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

/** External Apps: Expo apps developed outside the Studio. The Admin registers them; their PMs upload versions. */
export default function ExternalAppsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "Admin";
  const [items, setItems] = useState([]);
  const [managers, setManagers] = useState([]);
  const [editing, setEditing] = useState(null); // null | {} (new) | app
  const [error, setError] = useState(null);
  const load = useCallback(() => {
    externalAppService
      .list()
      .then((r) => setItems(r.items || []))
      .catch(setError);
  }, []);
  useEffect(() => {
    load();
    if (isAdmin)
      externalAppService.projectManagers().then(setManagers).catch(setError);
  }, [load, isAdmin]);

  return (
    <div className="container-fluid py-2">
      <PageHeader
        breadcrumbs={[{ label: "External Apps" }]}
        title="External Apps"
        subtitle="Expo apps developed outside the Studio: upload a tested version (ZIP), request a build, get the APK."
        actions={
          isAdmin && !editing ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setEditing({})}
            >
              <i className="bi bi-plus-lg me-1" aria-hidden="true" />
              Register app
            </button>
          ) : null
        }
      />
      <ErrorAlert
        error={error}
        title="External apps"
        onDismiss={() => setError(null)}
      />
      {editing && (
        <AppForm
          initial={
            editing.ExternalAppID
              ? {
                  id: editing.ExternalAppID,
                  appName: editing.AppName,
                  androidPackage: editing.AndroidPackage,
                  description: editing.Description || "",
                  isActive: Boolean(editing.IsActive),
                  managerIds: editing.ManagerIds || [],
                }
              : null
          }
          managers={managers}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
      <div className="card table-responsive">
        <table className="table table-sm mb-0 align-middle">
          <thead>
            <tr>
              <th>App</th>
              <th>Android package</th>
              <th>Project Managers</th>
              <th>Versions</th>
              <th>Latest</th>
              <th>Status</th>
              {isAdmin && <th aria-label="Actions" />}
            </tr>
          </thead>
          <tbody>
            {!items.length && (
              <tr>
                <td colSpan={isAdmin ? 7 : 6} className="text-muted p-3">
                  {isAdmin
                    ? "No external apps yet. Register one to let its Project Managers upload versions."
                    : "No external apps are assigned to you."}
                </td>
              </tr>
            )}
            {items.map((a) => (
              <tr key={a.ExternalAppID}>
                <td>
                  <Link to={`/external-apps/${a.ExternalAppID}`}>
                    {a.AppName}
                  </Link>
                  {a.Description && (
                    <div className="small text-muted">{a.Description}</div>
                  )}
                </td>
                <td>
                  <code>{a.AndroidPackage}</code>
                </td>
                <td className="small">{a.Managers || "—"}</td>
                <td>{a.VersionCount}</td>
                <td className="small">
                  {a.LatestVersion
                    ? `${a.LatestVersion} · ${new Date(a.LatestUploadedAt).toLocaleDateString()}`
                    : "—"}
                </td>
                <td>
                  <StatusBadge status={a.IsActive ? "Active" : "Inactive"} />
                </td>
                {isAdmin && (
                  <td>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary"
                      onClick={() => setEditing(a)}
                    >
                      Change
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
