
'use strict';

const { config, assertRuntimeConfig } = require('./shared/config');
const { logger } = require('./shared/logging/logger');
const { closePool } = require('./shared/db/pool');
const { createApp } = require('./app');
const { startLogRetention } = require('./shared/logging/logRetention');

assertRuntimeConfig();

const stopLogRetention = startLogRetention();
const app = createApp();

const startedAt = new Date();

const formatIST = (date) =>
  date.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour12: false
  });

function printStartupStatus() {
  console.log('\n==========================================');
  console.log(' RNLCS V9 MobileAppStudio Backend');
  console.log('==========================================');
  console.log(' API Server  : RUNNING');
  console.log(` API Port    : ${config.port}`);
  console.log(` Environment : ${process.env.NODE_ENV || 'development'}`);
  console.log(` Started At  : ${formatIST(startedAt)} IST`);
  console.log(' SQL Server  : NOT YET VERIFIED');
  console.log('==========================================\n');
}

const server = app.listen(config.port, () => {
  printStartupStatus();
});

server.on('error', (error) => {
  console.error('[CRITICAL] API server failed:', error.message);
});

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;

  stopLogRetention();

  console.log(`[STOP] MobileAppStudio Backend: ${signal}`);

  server.close(async () => {
    await closePool().catch(() => undefined);
    console.log('[STOP] MobileAppStudio Backend: STOPPED');
    process.exit(0);
  });

  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  logger.fatal(
    { module: 'server', action: 'unhandledRejection' },
    'Unhandled promise rejection'
  );
});
