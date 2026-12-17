'use strict';

const path = require('path');
const fs = require('fs');
const express = require('express');
const { config } = require('./shared/config');
const { correlationId } = require('./shared/middleware/correlationId');
const { requestLogger } = require('./shared/middleware/requestLogger');
const { authenticate, requireRole } = require('./shared/security/authenticate');
const { securityHeaders, corsAllowlist } = require('./shared/security/securityMiddleware');
const { errorHandler, notFoundHandler } = require('./shared/errors/errorHandler');

const healthRoutes = require('./features/health/healthRoutes');
const authRoutes = require('./features/auth/authRoutes');
const dashboardRoutes = require('./features/dashboard/dashboardRoutes');
const projectRoutes = require('./features/projects/projectRoutes');
const { sandboxRouter } = require('./features/preview/previewRoutes');
const { screenRouter } = require('./features/screens/screenRoutes');
const { auditRouter } = require('./features/audit/auditRoutes');
const gatewayRoutes = require('./features/gateway/gatewayRoutes');
const roleRoutes = require('./features/roles/roleRoutes');
const componentRoutes = require('./features/components/componentRoutes');

function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');

  app.use(securityHeaders());
  app.use(correlationId);
  app.use('/api', corsAllowlist());
  app.use(requestLogger);
  // JSON bodies are limited to 1 MB, except where files travel as base64 text:
  // gateway executions (File Upload to a gateway operation, about 5 MB files) and preview uploads (10 MB files).
  const smallJson = express.json({ limit: '1mb' });
  const largeJson = express.json({ limit: '8mb' });
  const uploadJson = express.json({ limit: '15mb' });
  app.use((req, res, next) => {
    if (req.path === '/api/admin/project-transfer/validate') return largeJson(req, res, next);
    if (/^\/api\/projects\/\d+\/preview\/uploads$/.test(req.path)) return uploadJson(req, res, next);
    if (/^\/api\/gateway\/environments\/[^/]+\/operations\/[^/]+\/executions$/.test(req.path)) return largeJson(req, res, next);
    if (/^\/api\/project-sql-objects\/\d+\/allowed-procedures\/\d+\/(test|execute)$/.test(req.path)) return largeJson(req, res, next);
    if (req.path === '/api/api-tester/send') return largeJson(req, res, next);
    return smallJson(req, res, next);
  });

  // Public routes
  app.use('/api/health', healthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/preview-sandbox', sandboxRouter);

  // Authenticated REST resources (Rule 03)
  app.use('/api/diagnostics', require('./features/monitor/diagnosticsRoutes'));
  app.use('/api/monitor', authenticate, requireRole('Admin','Project Manager','Developer'), require('./features/monitor/monitorRoutes'));
  app.use('/api/dashboard', authenticate, dashboardRoutes);
  app.use('/api/roles', authenticate, roleRoutes);
  app.use('/api/expo', authenticate, require('./features/expo/expoRoutes'));
  // Expo apps developed outside the Studio: register, upload versions (ZIP), build their APK (Increment 95).
  app.use('/api/external-apps', authenticate, require('./features/externalApps/externalAppRoutes'));
  app.use('/api/build-variables/:kind/:id', authenticate, requireRole('Admin', 'Project Manager'), require('./features/expo/buildVariableRoutes'));
  app.use('/api/components', authenticate, componentRoutes);
  app.use('/api/project-sql-objects', require('./features/projects/projectSqlObjectRoutes'));
  app.use('/api/project-api', require('./features/apiEndpoints/apiEndpointRoutes'));
  app.use('/api/development-status', authenticate, requireRole('Admin','Project Manager','Developer'), require('./features/developmentStatus/developmentStatusRoutes'));
  app.use('/api/projects', authenticate, projectRoutes);
  app.use('/api/screens', authenticate, screenRouter);
  app.use('/api/audit-logs', authenticate, requireRole('Admin'), auditRouter);
  // API Tester page (like Postman): any http(s) address from the Studio server; audited, nothing saved.
  app.use('/api/api-tester', authenticate, requireRole('Admin', 'Project Manager'), require('./features/apiTester/apiTesterRoutes'));
  app.use('/api/admin/project-transfer', authenticate, requireRole('Admin'), require('./features/projectTransfer/projectTransferRoutes'));
  app.use('/api/admin/ai-settings', authenticate, requireRole('Admin'), require('./features/aiSettings/aiSettingsRoutes'));
  app.get('/api/ai-access', authenticate, async (req,res,next)=>{try{const {getAIConfig}=require('./features/aiSettings/aiConfigStore');const {dbContext}=require('./shared/utils/requestContext');const c=await getAIConfig(dbContext(req));res.json({enabled:!!c?.Enabled,projectManagerAIEnabled:!!c?.ProjectManagerAIEnabled});}catch(e){next(e);}});
  app.use('/api/ai-designer', authenticate, requireRole('Project Manager','Developer'), require('./features/aiDesigner/aiDesignerRoutes'));
  app.use('/api/ai-project-builder', authenticate, requireRole('Project Manager'), require('./features/aiDesigner/aiProjectRoutes'));
  // Gateway: registry needs sign-in; executions authenticate per operation (OD-01)
  app.use('/api/gateway', gatewayRoutes);
  // Installed apps (no Studio sign-in): their own log (errors that never reached the server, accepted only for a
  // real project), then sign-in and sign-out (Increment 90).
  app.use('/api/app', require('./features/appLog/appLogRoutes'));
  app.use('/api/app', require('./features/appSession/appSessionRoutes'));

  app.use('/api', notFoundHandler);

  // Optional: serve the built Studio from the same origin.
  const studioDist = path.resolve(__dirname, '../../studio/dist');
  if (config.serveStudio && fs.existsSync(studioDist)) {
    app.use(express.static(studioDist));
    app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(path.join(studioDist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
