import { useState } from 'react';
import { gatewayService, envKeyOf } from '../gatewayService';
import ErrorAlert from '../../../shared/components/feedback/ErrorAlert';
import ConfirmDialog from '../../../shared/components/feedback/ConfirmDialog';
import ParameterInputs, { toParameterValues } from './ParameterInputs';
import ExecutionResult from './ExecutionResult';

/**
 * Runs a registered operation through the gateway as the signed-in user (Studio preview).
 * Write operations ask for confirmation every time (FR-PRV-002); the gateway refuses
 * writes that are not Low risk (CLR-003) and reports why.
 */
export default function RunOperationPanel({ operation, idPrefix = 'run', jsonFields, onResult, runLabel = 'Run' }) {
  const [values, setValues] = useState({});
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const isWrite = operation.accessType === 'Write';

  const run = async (confirmWrite) => {
    setRunning(true);
    setError(null);
    setConfirming(false);
    try {
      const r = await gatewayService.execute(envKeyOf(operation.environment), operation.operationKey, toParameterValues(operation.parameters, values), {
        confirmWrite,
      });
      setResult(r);
      onResult?.(r, values);
    } catch (err) {
      setResult(null);
      setError(err);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="run-panel">
      <ParameterInputs
        idPrefix={idPrefix}
        parameters={operation.parameters}
        values={values}
        onChange={setValues}
        errors={error?.fieldErrors}
        disabled={running}
      />
      <div className="d-flex align-items-center gap-2 flex-wrap mb-2">
        <button
          type="button"
          className={`btn btn-sm ${isWrite ? 'btn-outline-danger' : 'btn-primary'}`}
          onClick={() => (isWrite ? setConfirming(true) : run(false))}
          disabled={running}
        >
          {running ? <span className="spinner-border spinner-border-sm me-1" aria-hidden="true" /> : <i className="bi bi-play-fill me-1" aria-hidden="true" />}
          {runLabel}
        </button>
        <span className="small text-muted">
          {operation.environment} · {isWrite ? 'changes data (confirmation each time)' : 'read-only'} · timeout {operation.timeoutSeconds} s · max 5,000 rows
          per result set
        </span>
      </div>
      <ErrorAlert error={error} title="The gateway refused or failed the call" onDismiss={() => setError(null)} />
      <ExecutionResult result={result} jsonFields={jsonFields} />
      <ConfirmDialog
        show={confirming}
        title="Run a write operation"
        confirmLabel="Run and change data"
        busy={running}
        onConfirm={() => run(true)}
        onCancel={() => setConfirming(false)}
      >
        <strong>{operation.operationKey}</strong> runs <code>{operation.procedureName}</code> in <strong>{operation.environment}</strong> and changes data
        there. The call is audited. Continue?
      </ConfirmDialog>
    </div>
  );
}
