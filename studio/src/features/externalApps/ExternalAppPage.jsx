import { Fragment, useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../../shared/auth/AuthContext";
import PageHeader from "../../shared/components/layout/PageHeader";
import StatusBadge from "../../shared/components/data/StatusBadge";
import ErrorAlert from "../../shared/components/feedback/ErrorAlert";
import { externalAppService, sizeText } from "./externalAppService";
import BuildVariablesCard from "../expo/BuildVariablesCard";

/**
 * Upload a version (Project Manager / Admin). The server checks the ZIP before keeping it: no secrets, an Expo app,
 * the registered Android package. A rejected ZIP comes back with the points to fix and is not stored.
 */
function UploadCard({ appId, onUploaded }) {
  const [file, setFile] = useState(null);
  const [versionLabel, setVersionLabel] = useState("");
  const [notes, setNotes] = useState("");
  const [tested, setTested] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [inputKey, setInputKey] = useState(0);

  const upload = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const r = await externalAppService.uploadVersion(appId, file, {
        versionLabel: versionLabel.trim(),
        notes: notes.trim(),
        tested,
      });
      setResult({ label: versionLabel.trim(), notes: r.notes || [] });
      setFile(null);
      setVersionLabel("");
      setNotes("");
      setTested(false);
      setInputKey((k) => k + 1);
      onUploaded();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="card card-body mb-3"
      onSubmit={upload}
      aria-label="Upload version"
    >
      <h6 className="mb-1">Upload a version</h6>
      <p className="small text-muted mb-2">
        ZIP of the project folder (node_modules is removed automatically, max 50
        MB). Test it first with <code>npx expo start</code>. Do not include .env
        files, keystores or credentials: the upload is refused if it has any.
      </p>
      <ErrorAlert
        error={error}
        title="The version was not accepted"
        onDismiss={() => setError(null)}
      />
      {result && (
        <div className="alert alert-success py-2 small" role="status">
          Version {result.label} accepted.
          {result.notes.length > 0 && (
            <ul className="mb-0 mt-1">
              {result.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="row g-2">
        <div className="col-md-4">
          <label className="form-label" htmlFor="xv-file">
            Project ZIP
          </label>
          <input
            key={inputKey}
            id="xv-file"
            type="file"
            accept=".zip,application/zip"
            className="form-control"
            required
            onChange={(e) => setFile(e.target.files[0] || null)}
          />
        </div>
        <div className="col-md-2">
          <label className="form-label" htmlFor="xv-label">
            Version label
          </label>
          <input
            id="xv-label"
            className="form-control"
            required
            maxLength={40}
            pattern="[A-Za-z0-9][A-Za-z0-9._ \-]{0,39}"
            value={versionLabel}
            onChange={(e) => setVersionLabel(e.target.value)}
            placeholder="1.4.0"
          />
        </div>
        <div className="col-md-6">
          <label className="form-label" htmlFor="xv-notes">
            What changed
          </label>
          <input
            id="xv-notes"
            className="form-control"
            maxLength={1000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
      </div>
      <label className="form-check mt-2">
        <input
          type="checkbox"
          className="form-check-input"
          checked={tested}
          onChange={(e) => setTested(e.target.checked)}
        />
        <span className="form-check-label">
          I tested this version locally with Expo and it works.
        </span>
      </label>
      <div className="mt-2">
        <button
          type="submit"
          className="btn btn-primary"
          disabled={busy || !file || !tested}
        >
          {busy ? "Checking…" : "Upload and check"}
        </button>
      </div>
    </form>
  );
}

/** Request a build of one version: choose an APK profile from its eas.json (or the Studio's own). */
function RequestBuild({ version, onDone, onCancel }) {
  const apkProfiles = (version.Profiles || []).filter((p) => p.apk);
  const [profile, setProfile] = useState(apkProfiles[0]?.name || "");
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await externalAppService.requestBuild(
        version.ExternalAppVersionID,
        profile,
        remarks.trim() || null,
      );
      onDone();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className="border rounded p-2 mt-2 bg-light"
      aria-label={`Request build of ${version.VersionLabel}`}
    >
      <ErrorAlert
        error={error}
        title="The build was not requested"
        onDismiss={() => setError(null)}
      />
      <div className="small fw-semibold mb-1">
        Request a build of version {version.VersionLabel}
      </div>
      <div className="row g-2 align-items-end">
        <div className="col-md-4">
          <label
            className="form-label small"
            htmlFor={`bp-${version.ExternalAppVersionID}`}
          >
            EAS build profile (APK)
          </label>
          <select
            id={`bp-${version.ExternalAppVersionID}`}
            className="form-select form-select-sm"
            value={profile}
            onChange={(e) => setProfile(e.target.value)}
          >
            {apkProfiles.map((p) => (
              <option key={p.name} value={p.name}>
                {p.studio ? `${p.name} (Studio APK profile)` : p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="col-md-5">
          <label
            className="form-label small"
            htmlFor={`br-${version.ExternalAppVersionID}`}
          >
            Remarks for the Admin
          </label>
          <input
            id={`br-${version.ExternalAppVersionID}`}
            className="form-control form-control-sm"
            maxLength={1000}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
          />
        </div>
        <div className="col-md-3 d-flex gap-2">
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={busy || !profile}
            onClick={send}
          >
            {busy ? "Sending…" : "Send request"}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary"
            onClick={onCancel}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

/** One external app: its managers, the uploaded versions, upload, download and build requests. */
export default function ExternalAppPage() {
  const { externalAppId } = useParams();
  const { user } = useAuth();
  const isPm = user?.role === "Project Manager";
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [requesting, setRequesting] = useState(null);
  const [sent, setSent] = useState(null);

  const load = useCallback(() => {
    externalAppService.get(externalAppId).then(setData).catch(setError);
  }, [externalAppId]);
  useEffect(load, [load]);

  const app = data?.app;
  const download = (v) =>
    externalAppService.downloadVersion(v.ExternalAppVersionID).catch(setError);

  return (
    <div className="container-fluid py-2">
      <PageHeader
        breadcrumbs={[
          { label: "External Apps", to: "/external-apps" },
          { label: app?.AppName || "…" },
        ]}
        title={app?.AppName || "External app"}
        subtitle={
          app ? app.Description || "Expo app developed outside the Studio." : ""
        }
        badge={
          app ? (
            <StatusBadge status={app.IsActive ? "Active" : "Inactive"} />
          ) : null
        }
      />
      <ErrorAlert
        error={error}
        title="External app"
        onDismiss={() => setError(null)}
      />
      {app && (
        <>
          <div className="card card-body mb-3 small">
            <div className="row g-2">
              <div className="col-md-4">
                <div className="text-muted">Android package</div>
                <code>{app.AndroidPackage}</code>
              </div>
              <div className="col-md-8">
                <div className="text-muted">Project Managers</div>
                {data.managers
                  .map((m) => m.DisplayName || m.UserName)
                  .join(", ") || "—"}
              </div>
            </div>
          </div>
          {app.IsActive && (
            <UploadCard appId={app.ExternalAppID} onUploaded={load} />
          )}
          <BuildVariablesCard kind="external-app" id={app.ExternalAppID} />
          {sent && (
            <div className="alert alert-success py-2 small" role="status">
              Build of version {sent} requested. The Admin approves and starts
              it on <Link to="/builds">Build Requests</Link>.
            </div>
          )}
          <div className="card table-responsive">
            <table className="table table-sm mb-0 align-middle">
              <thead>
                <tr>
                  <th>Version</th>
                  <th>Uploaded</th>
                  <th>Size</th>
                  <th>Check</th>
                  <th>Expo project</th>
                  <th>APK profiles</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {!data.versions.length && (
                  <tr>
                    <td colSpan={7} className="text-muted p-3">
                      No versions yet.
                    </td>
                  </tr>
                )}
                {data.versions.map((v) => (
                  <Fragment key={v.ExternalAppVersionID}>
                    <tr>
                      <td>
                        <strong>{v.VersionLabel}</strong>
                        {v.AppVersion && (
                          <div className="small text-muted">
                            app.json {v.AppVersion}
                          </div>
                        )}
                        {v.Notes && <div className="small">{v.Notes}</div>}
                      </td>
                      <td className="small">
                        {new Date(v.UploadedAt).toLocaleString()}
                        <div className="text-muted">{v.UploadedByName}</div>
                      </td>
                      <td className="small">{sizeText(Number(v.SizeBytes))}</td>
                      <td className="small">
                        <StatusBadge status={v.Status} />
                        {(v.CheckResult?.notes || []).map((n) => (
                          <div key={n} className="text-muted">
                            {n}
                          </div>
                        ))}
                      </td>
                      <td className="small">
                        {v.ExpoProjectID ? (
                          <>
                            Linked{v.ExpoOwner ? ` to @${v.ExpoOwner}` : ""}
                            <div className="text-muted">
                              own project and signing key kept
                            </div>
                          </>
                        ) : (
                          <span className="text-muted">
                            Not linked: built under the Studio account
                          </span>
                        )}
                      </td>
                      <td className="small">
                        {(v.Profiles || [])
                          .filter((p) => p.apk)
                          .map((p) => p.name)
                          .join(", ")}
                      </td>
                      <td className="text-nowrap">
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary me-1"
                          onClick={() => download(v)}
                          title="Download the ZIP as stored (cleaned)"
                        >
                          <i className="bi bi-download" aria-hidden="true" />{" "}
                          ZIP
                        </button>
                        {isPm && v.Status === "Ready" && (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary me-1"
                            onClick={() => {
                              setSent(null);
                              setRequesting(v.ExternalAppVersionID);
                            }}
                          >
                            Request build
                          </button>
                        )}
                        {v.BuildRequestID && (
                          <Link className="btn btn-sm btn-link" to={`/builds`}>
                            Request #{v.BuildRequestID}
                          </Link>
                        )}
                      </td>
                    </tr>
                    {requesting === v.ExternalAppVersionID && (
                      <tr>
                        <td colSpan={7} className="pt-0">
                          <RequestBuild
                            version={v}
                            onCancel={() => setRequesting(null)}
                            onDone={() => {
                              setRequesting(null);
                              setSent(v.VersionLabel);
                              load();
                            }}
                          />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
