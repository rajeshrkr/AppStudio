import { useState } from 'react';
import { http } from '../../shared/api/httpClient';
import { completionPlan } from './completionPlan';

const names = (list) => list.map((s) => s.ScreenName).join(', ');

/** Project Manager: complete every screen and the application in one click (one transaction on the server). */
export default function CompleteApplicationPanel({ projectId, data, onDone, onError }) {
  const [remarks, setRemarks] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  const summary = data?.summary;
  if (!summary) return null;
  if (summary.ProjectStatus === 'APPLICATION_COMPLETED') {
    return (
      <div className="alert alert-success py-2 mb-2">
        Application completed. {done ? `${done.ScreensCompleted} screen(s) completed, ${done.TestsRecorded} PASS test(s) recorded.` : ''}
      </div>
    );
  }

  const plan = completionPlan(data.screens, data.tests);
  const complete = async () => {
    setBusy(true);
    try {
      const result = await http.post(`/development-status/${projectId}/complete-application`, {
        expectedRevision: summary.ProjectRevision,
        remarks,
      });
      setDone(result);
      setRemarks('');
      setConfirming(false);
      await onDone();
    } catch (e) {
      onError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border rounded p-2 mb-3 bg-light">
      <div className="fw-semibold mb-1">Complete application in one click</div>
      <ul className="small mb-2 ps-3">
        <li>
          {plan.toComplete.length
            ? `${plan.toComplete.length} screen(s) move to Screen Completed: ${names(plan.toComplete)}`
            : 'All screens are already completed.'}
        </li>
        {plan.toTest.length > 0 && <li>A PASS functional test is recorded (with your remarks) for: {names(plan.toTest)}</li>}
        <li>The application moves to Application Completed. Every change is kept in the status history.</li>
      </ul>
      {plan.failed.length > 0 && (
        <div className="alert alert-warning py-1 px-2 small mb-2" role="alert">
          Last functional test failed for: <strong>{names(plan.failed)}</strong>. Select the screen above and record a PASS first.
        </div>
      )}
      {summary.TotalScreens === 0 && <div className="text-muted small mb-2">The application has no screens yet.</div>}
      <label className="form-label small mb-1" htmlFor="completeRemarks">Remarks (mandatory)</label>
      <textarea id="completeRemarks" className="form-control form-control-sm mb-2" rows={2} maxLength={1000} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
      {!confirming ? (
        <button type="button" className="btn btn-success btn-sm" disabled={busy || !plan.canComplete || !remarks.trim()} onClick={() => setConfirming(true)}>
          Complete Application
        </button>
      ) : (
        <div className="d-flex align-items-center gap-2">
          <span className="small">Complete {plan.toComplete.length} screen(s) and the application now?</span>
          <button type="button" className="btn btn-success btn-sm" disabled={busy} onClick={complete}>
            {busy ? 'Completing…' : 'Yes, complete'}
          </button>
          <button type="button" className="btn btn-outline-secondary btn-sm" disabled={busy} onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
