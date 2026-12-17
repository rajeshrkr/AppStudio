'use strict';

/** Patterns that indicate credentials or secrets (FR-DJ-005, FR-GEN-005). */
const SECRET_PATTERNS = [
  { name: 'connection string', re: /\b(server|data source|initial catalog)\s*=\s*[^;]+;/i },
  { name: 'password assignment', re: /\b(password|pwd|passwd)\s*[=:]\s*\S+/i },
  { name: 'bearer token', re: /\bbearer\s+[A-Za-z0-9\-_.=]{20,}/i },
  { name: 'JWT', re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/ },
  { name: 'private key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'AWS access key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'credentials in URL', re: /\b[a-z][a-z0-9+.-]*:\/\/[^/\s:@]+:[^/\s@]+@/i },
];

function findSecret(text) {
  if (typeof text !== 'string' || text.length === 0) return null;
  const hit = SECRET_PATTERNS.find((p) => p.re.test(text));
  return hit ? hit.name : null;
}

module.exports = { findSecret, SECRET_PATTERNS };
