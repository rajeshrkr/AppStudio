#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT/studio"
echo '[1/4] Visual SP Builder Node regression tests'
node --test src/features/visualSp/sqlGenerator.node.test.js
echo '[2/4] Static Studio integration checks'
node scripts/verify-visual-sp-integration.mjs
echo '[3/4] Installing frontend dependencies from lockfile'
if [ -f package-lock.json ]; then
  npm ci --no-audit --no-fund
else
  npm install --no-audit --no-fund
fi
echo '[4/4] React production build'
npm run build
echo 'Visual SP Builder source checks completed. Browser interactions and SQL Server compilation still require manual UAT.'
