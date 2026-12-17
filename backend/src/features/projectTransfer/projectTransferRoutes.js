'use strict';
const express = require('express');
const crypto = require('crypto');
const { dbContext, auditParams } = require('../../shared/utils/requestContext');
const { executeProcedure, executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { AppError } = require('../../shared/errors/AppError');
const { getProjectDesignData } = require('../designs/designService');
const { validateDesign } = require('rnlcs-generator');
const router = express.Router();
const canonical = (value) => JSON.stringify(value);
const hash = (value) => crypto.createHash('sha256').update(canonical(value)).digest('hex');
function definitionFingerprint(value) {
  if (value == null) return null;
  try { return hash(typeof value === 'string' ? JSON.parse(value) : value); }
  catch { return null; }
}
const { walk } = require('../components/componentPolicy');
function referencedComponentIds(payload) {
  const ids = new Set();
  for (const screen of payload.screens || []) for (const { node } of walk(screen.design?.components)) {
    if (Number.isSafeInteger(Number(node.masterComponentId))) ids.add(Number(node.masterComponentId));
  }
  return ids;
}
function remapPayload(payload, mapping) {
  const cloned = JSON.parse(JSON.stringify(payload));
  for (const screen of cloned.screens) for (const { node } of walk(screen.design?.components)) {
    const target = mapping.get(Number(node.masterComponentId));
    if (!target) throw AppError.badRequest('Unmapped component in project package.');
    node.masterComponentId = target.ComponentID;
    node.masterComponentVersion = target.VersionNumber;
  }
  return cloned;
}
// Cross-environment reference audit. Fail closed: a source-server numeric identifier
// is never considered portable merely because a target row has the same number.
const ENV_ID_KEYS = /^(targetScreenId|screenId|dataSourceId|datasourceId|connectionId|gatewayOperationId|storedProcedureId|procedureId|componentReleaseId|projectId|apiEndpointId)$/i;
const ENV_VALUE_KEYS = /^(apiBaseUrl|baseUrl|connectionString|serverName|databaseName|password|secret|apiKey)$/i;
const SCREEN_NAME_KEYS = /^(targetScreenName|navigateToScreen|destinationScreen|screenName)$/i;
const WORKFLOW_KEYS = /^(events|actions|workflows|navigation|dataBindings|dataSources|dataSource|bindings|onLoad|onEnter|onRefresh|onLeave|onChange)$/i;
function auditDependencies(screen, screenNames) {
  const issues = [];
  const seen = new WeakSet();
  function scan(value, path = 'screen', depth = 0) {
    if (depth > 60) { issues.push(`${path}: nesting limit exceeded.`); return; }
    if (value == null) return;
    if (typeof value === 'string' && /^[[{]/.test(value.trim())) {
      // Some legacy event/action metadata is JSON serialized within a string.
      try { scan(JSON.parse(value), `${path}(json)`, depth + 1); } catch { /* ordinary text */ }
      return;
    }
    if (typeof value !== 'object') return;
    if (seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) return value.forEach((item, index) => scan(item, `${path}[${index}]`, depth + 1));
    for (const [key, child] of Object.entries(value)) {
      const at = `${path}.${key}`;
      if (ENV_ID_KEYS.test(key) && child !== null && child !== '')
        issues.push(`${at}: source-environment ID requires explicit target mapping.`);
      if (ENV_VALUE_KEYS.test(key) && child !== null && child !== '')
        issues.push(`${at}: environment-specific value must be configured on target.`);
      if (SCREEN_NAME_KEYS.test(key) && key.toLowerCase() !== 'screenname' && typeof child === 'string' && child.trim() && !screenNames.has(child.trim().toLowerCase()))
        issues.push(`${at}: navigation destination "${child}" is not included in the package.`);
      if (WORKFLOW_KEYS.test(key) && child != null && typeof child !== 'object' && typeof child !== 'string')
        issues.push(`${at}: unsupported workflow/dependency structure.`);
      scan(child, at, depth + 1);
    }
  }
  scan(screen.design, `${screen.screenName}.design`);
  scan(screen.landingConfig, `${screen.screenName}.landingConfig`);
  // Additional screen metadata is audited too; do not re-audit its design.
  const { design, landingConfig, ...other } = screen;
  scan(other, `${screen.screenName}.metadata`);
  return [...new Set(issues)];
}
// Increment 50: produce a deterministic dependency inventory for operator review.
// Do not treat a numeric ID from another environment as a valid target ID.
const TRANSFER_REFERENCE_KEYS = {
  screen: /^(targetScreenId|screenId)$/i,
  datasource: /^(dataSourceId|datasourceId|connectionId)$/i,
  procedure: /^(storedProcedureId|procedureId|allowedProcedureId)$/i,
  gateway: /^(gatewayOperationId|operationId)$/i,
};
function dependencyInventory(payload) {
  const entries = [], seen = new Set();
  function scan(value, path, screenName, depth = 0) {
    if (depth > 60 || value == null) return;
    if (typeof value === 'string' && /^[[{]/.test(value.trim())) {
      try { scan(JSON.parse(value), path + '(json)', screenName, depth + 1); } catch (_) { /* literal */ }
      return;
    }
    if (typeof value !== 'object') return;
    if (Array.isArray(value)) { value.forEach((v,i)=>scan(v,`${path}[${i}]`,screenName,depth+1)); return; }
    for (const [key,child] of Object.entries(value)) {
      const at = `${path}.${key}`;
      const kind = Object.keys(TRANSFER_REFERENCE_KEYS).find(k=>TRANSFER_REFERENCE_KEYS[k].test(key));
      if (kind && child !== null && child !== '' && Number.isSafeInteger(Number(child)) && Number(child)>0) {
        const identity = `${screenName}:${at}:${kind}:${child}`;
        if (!seen.has(identity)) { seen.add(identity); entries.push({screenName,path:at,kind,sourceId:Number(child),status:'REQUIRES_TARGET_MAPPING'}); }
      }
      scan(child,at,screenName,depth+1);
    }
  }
  for (const screen of payload?.screens || []) scan(screen, 'screen',screen.screenName || 'Unnamed');
  return entries;
}
// Portable identities are labels plus datasource association, never numeric IDs.
async function readSqlIdentities(projectId, ctx) {
  const [connections, procedures] = await Promise.all([
    executeProcedure('MobileCode_ProjectSqlConnection_Listsp',[param.int('ProjectID',projectId)],ctx),
    executeProcedure('MobileCode_ProjectAllowedProcedure_List_sp',[param.int('ProjectID',projectId)],ctx)
  ]);
  const datasources = (connections.recordsets[0] || []).filter(r=>r.IsActive===true||r.IsActive===1).map(r=>({
    sourceId:Number(r.ConnectionID), name:String(r.DataSourceName||'').trim()
  }));
  const names = new Map(datasources.map(d=>[d.sourceId,d.name]));
  const proceduresList = (procedures.recordsets[0] || []).filter(r=>names.has(Number(r.ConnectionID))).map(r=>({
    sourceId:Number(r.AllowedProcedureID), datasourceName:names.get(Number(r.ConnectionID)),
    schema:String(r.SchemaName||'').trim(), name:String(r.ProcedureName||'').trim()
  }));
  return {datasources,procedures:proceduresList};
}
function comparePortableIdentities(source, target, dependencies) {
  const normalize = value=>String(value||'').trim().toLowerCase();
  const results=[];
  for(const dep of dependencies) {
    if(!['datasource','procedure'].includes(dep.kind)) continue;
    const sourceRow = (source?.[dep.kind==='datasource'?'datasources':'procedures']||[]).find(r=>Number(r.sourceId)===Number(dep.sourceId));
    if(!sourceRow) { results.push({...dep,status:'SOURCE_IDENTITY_MISSING',candidates:[]}); continue; }
    const targetRows = target?.[dep.kind==='datasource'?'datasources':'procedures']||[];
    const matches = targetRows.filter(row=>dep.kind==='datasource'
      ? normalize(row.name)===normalize(sourceRow.name)
      : normalize(row.datasourceName)===normalize(sourceRow.datasourceName) && normalize(row.schema)===normalize(sourceRow.schema) && normalize(row.name)===normalize(sourceRow.name));
    results.push({kind:dep.kind,sourceId:dep.sourceId,sourceIdentity:sourceRow,status:matches.length===1?'NAME_MATCH_ONLY':matches.length?'AMBIGUOUS':'NOT_FOUND',candidates:matches.map(r=>({targetId:r.sourceId,...r}))});
  }
  return results;
}
function cleanProject(project) {
  const { projectId, apiBaseUrlDev, apiBaseUrlTest, apiBaseUrlProd, ...portable } = project;
  return portable;
}
function packageCheck(input) {
  const errors = [];
  if (!input || input.format !== 'rnlcs-studio-project' || input.schemaVersion !== 1) errors.push('Unsupported package format/version.');
  const payload = input?.payload;
  if (!payload || !payload.project || !Array.isArray(payload.screens)) errors.push('Missing project or screens.');
  if (payload?.screens?.length > 300) errors.push('Maximum 300 screens per package.');
  if (payload?.screens) {
    const names = new Set();
    for (const [index, screen] of payload.screens.entries()) {
      if (!screen || typeof screen.screenName !== 'string' || screen.screenName.length > 150 || !screen.screenName.trim()) errors.push(`Screen ${index + 1} has an invalid name.`);
      if (names.has(screen?.screenName?.toLowerCase())) errors.push(`Duplicate screen name: ${screen.screenName}`);
      names.add(screen?.screenName?.toLowerCase());
      if (screen?.design) {
        const result = validateDesign(screen.design);
        if (!result.valid) errors.push(`Screen ${screen.screenName}: invalid design metadata.`);
      }
    }
  }
  if (payload?.dependencyInventory && JSON.stringify(payload.dependencyInventory) !== JSON.stringify(dependencyInventory(payload))) errors.push('Dependency inventory does not match screen metadata.');
  if (!input?.checksum || input.checksum !== hash(payload)) errors.push('Package checksum mismatch.');
  return { valid: errors.length === 0, errors, projectName: payload?.project?.projectName || '', screenCount: payload?.screens?.length || 0, warnings: ['Target server component releases, stored procedures and datasource mappings must be verified before applying.', 'Environment-specific URLs, SQL credentials, API keys and user assignments are excluded.'] };
}
router.get('/projects/:projectId/export', async (req, res) => {
  const projectId = Number(req.params.projectId);
  if (!Number.isSafeInteger(projectId) || projectId < 1) throw AppError.badRequest('Invalid project ID.');
  const data = await getProjectDesignData(projectId, dbContext(req));
  const sqlIdentities = await readSqlIdentities(projectId, dbContext(req));
  const payload = {
    project: cleanProject(data.project),
    portableSqlIdentities: sqlIdentities,
    screens: data.screens.map(({ screenId, ...screen }) => screen),
    dependencyInventory: dependencyInventory({ screens: data.screens }),
    componentRequirements: (data.approvedComponents || []).filter(c => referencedComponentIds({ screens: data.screens }).has(Number(c.ComponentID))).map(c => ({
      componentId: Number(c.ComponentID), componentKey: c.ComponentKey,
      adapterKey: c.AdapterKey, version: Number(c.VersionNumber),
      sourceType: c.SourceType, definitionHash: definitionFingerprint(c.DefinitionJson)
    })),
  };
  const archive = { format: 'rnlcs-studio-project', schemaVersion: 1, exportedAt: new Date().toISOString(), payload, checksum: hash(payload) };
  res.set('Content-Disposition', `attachment; filename="rnlcs-project-${projectId}.json"`);
  res.set('Cache-Control', 'no-store');
  res.json(archive);
});
router.post('/validate', (req, res) => {
  const result = packageCheck(req.body);
  res.json({ ...result, canApply: false, reason: 'Safe database import requires target-environment dependency mapping and transactional stored procedures; automatic import is not enabled.' });
});
// Target release is explicitly chosen on the destination server. No automatic library upgrades.
router.get('/target-releases', async (req, res) => {
  const result = await executeProcedure('MobileCode_ComponentRelease_List_sp', [], dbContext(req));
  res.json((result.recordsets[0] || []).map(r => ({ releaseId:r.ReleaseID, versionLabel:r.VersionLabel, componentCount:r.ComponentCount })));
});
async function inspectTarget(pkg, releaseId, ctx) {
  const check = packageCheck(pkg);
  if (!check.valid) return { ...check, canApply:false };
  const release = Number(releaseId);
  if (!Number.isSafeInteger(release) || release < 1) return { ...check, canApply:false, errors:['Select a target component release.'] };
  const rows = (await executeProcedure('MobileCode_ComponentRelease_Items_sp',[param.int('ReleaseID',release)],ctx)).recordsets[0] || [];
  if (!rows.length) return { ...check, canApply:false, errors:['Target release is empty or missing.'] };
  const issues=[];
  const dependencies = dependencyInventory(pkg.payload);
  const mapping = new Map();
  const requirements = new Map((pkg.payload.componentRequirements || []).map(r => [Number(r.componentId),r]));
  const targetsByKey = new Map();
  for (const row of rows) {
    const key = String(row.ComponentKey || '').toLowerCase();
    if (!targetsByKey.has(key)) targetsByKey.set(key, []);
    targetsByKey.get(key).push(row);
  }
  for (const id of referencedComponentIds(pkg.payload)) {
    const requirement = requirements.get(id);
    if (!requirement || !requirement.componentKey || !requirement.definitionHash || !requirement.adapterKey) {
      issues.push(`Source component ${id}: portable identity or definition fingerprint missing; re-export from Increment 48.`);
      continue;
    }
    const candidates = targetsByKey.get(String(requirement.componentKey).toLowerCase()) || [];
    const matches = candidates.filter(row =>
      row.PublishStatus === 'Published' && row.SourceType !== 'ThirdParty' &&
      row.AdapterKey === requirement.adapterKey &&
      Number(row.VersionNumber) === Number(requirement.version) &&
      definitionFingerprint(row.DefinitionJson) === requirement.definitionHash
    );
    if (matches.length !== 1) {
      issues.push(`Component ${requirement.componentKey} (source ID ${id}): ${matches.length ? 'ambiguous' : 'no exact'} published definition match in target release.`);
    } else mapping.set(id,matches[0]);
  }
  const screenNames = new Set(pkg.payload.screens.map(s => String(s.screenName || '').trim().toLowerCase()));
  for (const screen of pkg.payload.screens) {
    for (const issue of auditDependencies(screen, screenNames)) issues.push(`${screen.screenName}: ${issue}`);
    for (const {node,ptr} of walk(screen.design?.components)) {
      const target = mapping.get(Number(node.masterComponentId));
      if (!target) continue;
      const adapterType = {TextInput:'TextBox',Label:'DisplayField'}[target.AdapterKey] || target.AdapterKey;
      if (node.type !== adapterType) issues.push(`${screen.screenName}${ptr}: component adapter type differs from target definition.`);
    }
  }
  return { ...check, canApply:issues.length===0, errors:issues, dependencies, dependencyCounts:dependencies.reduce((acc,d)=>(acc[d.kind]=(acc[d.kind]||0)+1,acc),{}), releaseId:release, targetComponentCount:rows.length,
    componentMappings:[...mapping].map(([sourceId,target])=>({sourceId,targetId:Number(target.ComponentID),componentKey:target.ComponentKey,version:Number(target.VersionNumber)})),
    warnings:[...check.warnings,'Component identities are mapped by key, adapter, version and definition fingerprint. Import creates a NEW Draft project only.'] };

}
// Read-only destination catalog. IDs are scoped to an existing target project;
// names help operators review mappings, but ID existence is NOT identity equivalence.
router.get('/target-projects/:projectId/catalog', async (req,res) => {
  const projectId = Number(req.params.projectId);
  if (!Number.isSafeInteger(projectId) || projectId < 1) throw AppError.badRequest('Invalid target project ID.');
  const ctx = dbContext(req);
  const [connections, procedures] = await Promise.all([
    executeProcedure('MobileCode_ProjectSqlConnection_Listsp',[param.int('ProjectID',projectId)],ctx),
    executeProcedure('MobileCode_ProjectAllowedProcedure_List_sp',[param.int('ProjectID',projectId)],ctx)
  ]);
  const datasources = (connections.recordsets[0] || []).filter(r=>r.IsActive===true||r.IsActive===1).map(r=>({
    id:Number(r.ConnectionID), name:String(r.DataSourceName || ''), kind:'datasource'
  }));
  const allowedConnections = new Set(datasources.map(d=>d.id));
  const storedProcedures = (procedures.recordsets[0] || []).filter(r=>allowedConnections.has(Number(r.ConnectionID))).map(r=>({
    id:Number(r.AllowedProcedureID), connectionId:Number(r.ConnectionID),
    name:`${r.SchemaName}.${r.ProcedureName}`, kind:'procedure'
  }));
  res.set('Cache-Control','no-store');
  res.json({projectId,datasources,storedProcedures,warning:'Catalog IDs are target-project scoped. Source identity has not been verified; no mapping is approved or applied.'});
});
// Increment 55: server-verified catalog membership and label comparison.
// This deliberately does NOT certify cross-environment identity or authorize import.
router.post('/target-projects/:projectId/verify-candidates', async (req,res) => {
  const projectId = Number(req.params.projectId);
  if (!Number.isSafeInteger(projectId) || projectId < 1) throw AppError.badRequest('Invalid target project ID.');
  const candidates = req.body?.candidates;
  if (!Array.isArray(candidates) || candidates.length > 500) throw AppError.badRequest('Maximum 500 candidate mappings required.');
  const ctx = dbContext(req);
  const [connections, procedures] = await Promise.all([
    executeProcedure('MobileCode_ProjectSqlConnection_Listsp',[param.int('ProjectID',projectId)],ctx),
    executeProcedure('MobileCode_ProjectAllowedProcedure_List_sp',[param.int('ProjectID',projectId)],ctx)
  ]);
  const activeConnections = new Map((connections.recordsets[0] || [])
    .filter(r=>r.IsActive===true||r.IsActive===1)
    .map(r=>[Number(r.ConnectionID),r]));
  const allowedProcedures = new Map((procedures.recordsets[0] || [])
    .filter(r=>activeConnections.has(Number(r.ConnectionID)))
    .map(r=>[Number(r.AllowedProcedureID),r]));
  const results = candidates.map(item => {
    const kind = String(item?.kind || '');
    const sourceId = Number(item?.sourceId);
    const targetId = Number(item?.targetId);
    const expectedName = String(item?.expectedName || '').trim();
    if (!['datasource','procedure'].includes(kind) || !Number.isSafeInteger(sourceId) || sourceId < 1 || !Number.isSafeInteger(targetId) || targetId < 1)
      return {kind,sourceId,targetId,status:'INVALID',reason:'Invalid mapping type or IDs.'};
    const row = kind === 'datasource' ? activeConnections.get(targetId) : allowedProcedures.get(targetId);
    if (!row) return {kind,sourceId,targetId,status:'NOT_FOUND',reason:'Target ID is not registered and active in the selected project.'};
    const targetName = kind === 'datasource' ? String(row.DataSourceName || '') : `${row.SchemaName}.${row.ProcedureName}`;
    const nameMatches = !!expectedName && expectedName.toLowerCase() === targetName.toLowerCase();
    return {kind,sourceId,targetId,targetName,status:nameMatches?'NAME_MATCH':'CATALOG_FOUND',
      reason:nameMatches?'Catalog membership and supplied label match; source identity still unverified.':'Target exists, but source identity is not established.'};
  });
  res.set('Cache-Control','no-store');
  res.json({projectId,results,canApply:false,warning:'A target catalog match is not proof of source identity. Import remains blocked until portable source identity and safe remapping are implemented.'});
});
// Increment 56: read-only comparison of portable source names with target catalog.
// A matching label is not proof of identical SQL schema, parameters, or behavior.
router.post('/target-projects/:projectId/compare-portable', async (req,res) => {
  const projectId=Number(req.params.projectId);
  if(!Number.isSafeInteger(projectId)||projectId<1) throw AppError.badRequest('Invalid target project ID.');
  const check=packageCheck(req.body?.package);
  if(!check.valid) throw AppError.badRequest('Invalid transfer package.',check.errors);
  const payload=req.body.package.payload;
  const dependencies=dependencyInventory(payload);
  const target=await readSqlIdentities(projectId,dbContext(req));
  const results=comparePortableIdentities(payload.portableSqlIdentities,target,dependencies.filter(d=>['datasource','procedure'].includes(d.kind)));
  res.set('Cache-Control','no-store');
  res.json({projectId,results,canApply:false,warning:'Name matching is informational only. SQL definitions, permissions, gateway and navigation mappings require verification; import remains blocked for unresolved dependencies.'});
});
router.post('/preflight', async (req,res) => {
  res.json(await inspectTarget(req.body.package,req.body.releaseId,dbContext(req)));
});
router.post('/apply', async (req,res) => {
  const report = await inspectTarget(req.body.package,req.body.releaseId,dbContext(req));
  if (!report.canApply) throw AppError.badRequest('Project import blocked by preflight validation.',report.errors);
  if (req.body.confirm !== 'CREATE_NEW_DRAFT') throw AppError.badRequest('Explicit create-new confirmation is required.');
  const projectName = String(req.body.targetProjectName || '').trim();
  if (!projectName || projectName.length>150) throw AppError.badRequest('Valid target project name required.');
  const row = await executeProcedureSingle('MobileCode_ProjectTransfer_Import_sp',[
    param.nvarchar('Payload',JSON.stringify(remapPayload(req.body.package.payload,new Map(report.componentMappings.map(m=>[m.sourceId,{ComponentID:m.targetId,VersionNumber:m.version}]))))),param.nvarchar('TargetProjectName',projectName,150),
    param.int('TargetReleaseID',report.releaseId),...auditParams(req)
  ],dbContext(req));
  res.status(201).json({projectId:row.ProjectID,projectName:row.ProjectName,status:'Draft'});
});
module.exports = router;
module.exports.packageCheck = packageCheck;
module.exports.auditDependencies = auditDependencies;
module.exports.dependencyInventory = dependencyInventory;
