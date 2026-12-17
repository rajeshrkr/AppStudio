import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../shared/auth/AuthContext';
import ErrorAlert from '../../shared/components/feedback/ErrorAlert';

const FEATURES = [
  { icon: 'bi-grid-1x2', title: 'Visual screen design', detail: 'Components, themes and navigation on a live phone preview' },
  { icon: 'bi-diagram-3', title: 'Actions & data', detail: 'Readable steps over approved stored procedures and APIs' },
  { icon: 'bi-phone', title: 'Build & deliver', detail: 'Reviewed Android builds on Expo, followed step by step' },
];

export default function LoginPage() {
  const { login, isAuthenticated, signOutReason } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ userName: '', password: '' });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  if (isAuthenticated) return <Navigate to={location.state?.from || '/'} replace />;

  const update = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
    setErrors((er) => ({ ...er, [field]: undefined }));
    if (submitError) setSubmitError(null);
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = {};
    if (!form.userName.trim()) nextErrors.userName = 'User name is required.';
    if (!form.password) nextErrors.password = 'Password is required.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSubmitting(true);
    setSubmitError(null);
    try {
      await login(form.userName.trim(), form.password);
      navigate(location.state?.from || '/', { replace: true });
    } catch (err) {
      setSubmitError(err);
      setForm((f) => ({ ...f, password: '' }));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-page">
      <aside className="login-brand" aria-label="RNLCS Studio">
        <div className="login-brand-top">
          <span className="login-logo" aria-hidden="true">
            <i className="bi bi-layers-fill" />
          </span>
          <span className="login-product-mark">
            RNLCS Studio <span>V9</span>
          </span>
        </div>
        <div className="login-brand-body">
          <div className="login-eyebrow">ENTERPRISE MOBILE PLATFORM</div>
          <h1>
            Design, connect and ship
            <br />
            <span>mobile apps with confidence.</span>
          </h1>
          <p className="tagline">One governed workspace for screens, actions and secure data access — from design to signed Android build.</p>
          <ul className="login-features">
            {FEATURES.map((f) => (
              <li key={f.title}>
                <i className={`bi ${f.icon}`} aria-hidden="true" />
                <span>
                  <strong>{f.title}</strong>
                  <small>{f.detail}</small>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="login-brand-foot">
          <i className="bi bi-shield-check" aria-hidden="true" /> Data access through approved stored procedures only
        </div>
      </aside>

      <main className="login-main">
        <section className="login-card" aria-labelledby="sign-in-title">
          <div className="login-card-brand" aria-hidden="true">
            <span className="login-logo">
              <i className="bi bi-layers-fill" />
            </span>
            <span className="login-product-mark">
              RNLCS Studio <span>V9</span>
            </span>
          </div>
          <div className="login-card-eyebrow">SECURE STUDIO ACCESS</div>
          <h2 id="sign-in-title">Sign in</h2>
          <p className="login-card-sub">Use your Studio account to continue.</p>
          {signOutReason && !submitError && <div className="alert alert-warning py-2 small">{signOutReason}</div>}
          <ErrorAlert error={submitError} title="Sign in failed" onDismiss={() => setSubmitError(null)} />

          <form onSubmit={onSubmit} noValidate>
            <div className="mb-3">
              <label htmlFor="userName" className="form-label login-field-label">
                Username
              </label>
              <div className="input-group has-validation">
                <span className="input-group-text">
                  <i className="bi bi-person" aria-hidden="true" />
                </span>
                <input
                  id="userName"
                  className={`form-control ${errors.userName ? 'is-invalid' : ''}`}
                  placeholder="Enter your username"
                  autoComplete="username"
                  value={form.userName}
                  onChange={update('userName')}
                  disabled={submitting}
                  maxLength={100}
                  autoFocus
                  aria-invalid={Boolean(errors.userName)}
                  aria-describedby={errors.userName ? 'username-error' : undefined}
                />
                {errors.userName && (
                  <div id="username-error" className="invalid-feedback">
                    {errors.userName}
                  </div>
                )}
              </div>
            </div>
            <div className="mb-4">
              <label htmlFor="password" className="form-label login-field-label">
                Password
              </label>
              <div className="input-group has-validation">
                <span className="input-group-text">
                  <i className="bi bi-lock" aria-hidden="true" />
                </span>
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  className={`form-control ${errors.password ? 'is-invalid' : ''}`}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  value={form.password}
                  onChange={update('password')}
                  disabled={submitting}
                  maxLength={200}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? 'password-error' : undefined}
                />
                <button
                  type="button"
                  className="btn login-eye"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  disabled={submitting}
                >
                  <i className={`bi ${showPassword ? 'bi-eye-slash' : 'bi-eye'}`} aria-hidden="true" />
                </button>
                {errors.password && (
                  <div id="password-error" className="invalid-feedback">
                    {errors.password}
                  </div>
                )}
              </div>
            </div>
            <button type="submit" className="btn btn-primary w-100 login-submit" disabled={submitting}>
              {submitting && <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />}
              {submitting ? (
                'Signing in...'
              ) : (
                <>
                  Sign in <i className="bi bi-arrow-right ms-2" aria-hidden="true" />
                </>
              )}
            </button>
          </form>
          <div className="login-security-note">
            <i className="bi bi-lock-fill" aria-hidden="true" /> Authorized users only · sign-ins are audited
          </div>
        </section>
        <footer className="login-footer">RNLCS Studio V9 · Internal use only</footer>
      </main>
    </div>
  );
}
