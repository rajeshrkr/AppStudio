'use strict';

/**
 * Gateway execution policy (FR-BND-006, FR-PRV-002, CLR-003, OD-01). Pure function, unit-tested.
 *
 * - Only operations registered for the requested environment run (AC-BND-002: discovery is not registration).
 * - Signed-in Studio users need their role in AllowedRoles.
 * - Callers without a token are the "Anonymous" role (generated apps until OD-04); allowed only when listed.
 * - Write operations run only when classified Low risk (fail closed, CLR-003), and Studio users must
 *   confirm every write execution (FR-PRV-002).
 * - Read operations always run inside a transaction that is rolled back, so a mis-classified
 *   procedure cannot persist changes through a Read registration.
 */
const ENVIRONMENTS = { development: 'Development', testing: 'Testing' };
const ANONYMOUS = 'Anonymous';

function rolesOf(operation) {
  return String(operation.allowedRoles || '')
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean);
}

/**
 * @returns {{ allowed: true, readOnly: boolean } | { allowed: false, status: number, code: string, message: string }}
 */
function decideExecution({ operation, environment, caller, confirmWrite }) {
  const envName = ENVIRONMENTS[environment];
  if (!envName) return deny(404, 'NOT_FOUND', 'Unknown environment. Use development or testing.');
  if (!operation) return deny(404, 'NOT_FOUND', `This operation is not registered for ${envName}.`);

  const roles = rolesOf(operation);
  const role = caller ? caller.role : ANONYMOUS;
  if (!roles.includes(role)) {
    if (!caller) return deny(401, 'UNAUTHORIZED', 'This operation requires sign-in.');
    return deny(403, 'FORBIDDEN', `Your role (${role}) is not allowed to run this operation.`);
  }

  if (operation.accessType === 'Write') {
    if (operation.riskLevel !== 'Low') {
      return deny(403, 'FORBIDDEN', `Write operations run only when classified Low risk in the POC (this one is ${operation.riskLevel}).`);
    }
    if (caller && confirmWrite !== true) {
      return deny(409, 'CONFIRMATION_REQUIRED', 'This operation changes data. Confirm the write to run it.');
    }
    return { allowed: true, readOnly: false };
  }
  return { allowed: true, readOnly: true };
}

function deny(status, code, message) {
  return { allowed: false, status, code, message };
}

module.exports = { decideExecution, rolesOf, ENVIRONMENTS, ANONYMOUS };
