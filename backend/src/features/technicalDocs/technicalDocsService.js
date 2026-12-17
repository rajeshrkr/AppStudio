 'use strict';
const { getProjectDesignData } = require('../designs/designService');
const crypto = require('node:crypto');
const SECRET = /password|secret|token|credential|authorization|apikey|api_key/i;
const ACTION = /action|event|onpress|onclick|onchange|onsubmit|onload|workflow|navigate/i;
const API = /endpoint|url|method|operationkey|gateway|api|request/i;
const SP = /storedprocedure|procedurename|spname|\bsp\b/i;
const MAX_DEPTH = 18;
function sanitize(value, key = '', depth = 0) {
  if (SECRET.test(key)) return '[REDACTED]';
  if (depth > MAX_DEPTH) return '[DEPTH LIMIT]';
  if (Array.isArray(value)) return value.map(v => sanitize(v, '', depth + 1));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,sanitize(v,k,depth+1)]));
  return value;
}
function walk(node, callback, path = '$', depth = 0) {
  if (depth > MAX_DEPTH || node === null || typeof node !== 'object') return;
  if (Array.isArray(node)) return node.forEach((v,i)=>walk(v,callback,`${path}[${i}]`,depth+1));
  callback(node,path);
  for (const [k,v] of Object.entries(node)) walk(v,callback,`${path}.${k}`,depth+1);
}
function extract(design) {
  const components = [], actions = [], apiReferences = [], procedureReferences = [];
  walk(design, (obj,path) => {
    const keys = Object.keys(obj);
    if ((obj.componentId || obj.masterComponentId || obj.type || obj.componentType) && (path.includes('component') || path.includes('children') || obj.componentId || obj.masterComponentId)) {
      components.push({path,componentId:obj.componentId ?? obj.masterComponentId ?? null,type:obj.type ?? obj.componentType ?? null,version:obj.componentVersion ?? obj.version ?? null,properties:sanitize(obj.props ?? obj.properties ?? {})});
    }
    for (const key of keys) {
      const val = obj[key];
      if (ACTION.test(key) && val != null) actions.push({path:`${path}.${key}`,definition:sanitize(val,key)});
      if (API.test(key) && val != null && typeof val !== 'object') apiReferences.push({path:`${path}.${key}`,value:sanitize(val,key)});
      if (SP.test(key) && val != null && typeof val !== 'object') procedureReferences.push({path:`${path}.${key}`,value:sanitize(val,key)});
    }
  });
  return {components,actions,apiReferences,procedureReferences};
}
function buildTraceability(screens, operations) {
  const registry = new Map();
  for (const op of operations) {
    if (!registry.has(op.operationKey)) registry.set(op.operationKey, []);
    registry.get(op.operationKey).push(op);
  }
  const traces = [];
  for (const screen of screens) {
    const design = screen.design;
    if (!design) continue;
    const uses = [];
    (Array.isArray(design.dataSources) ? design.dataSources : []).forEach((d,i) => {
      if (d?.kind === 'gateway' && typeof d.operationId === 'string')
        uses.push({ path:`/dataSources/${i}`, event:'dataSource', operationKey:d.operationId, inputs:d.inputs || [], outputs:d.outputs || [] });
    });
    function visit(components, path) {
      (Array.isArray(components) ? components : []).forEach((c,i) => {
        if (!c || typeof c !== 'object') return;
        const here=`${path}/${i}`;
        if (c.type === 'FileUpload' && c.props?.uploadTarget?.kind === 'gateway') {
          const target=c.props.uploadTarget;
          uses.push({path:`${here}/props/uploadTarget`,event:'upload',componentId:c.componentId ?? c.masterComponentId ?? null,operationKey:target.operationId,inputs:[target.contentParam,target.nameParam,target.typeParam].filter(Boolean).map(param=>({param})),outputs:[]});
        }
        visit(c.children,`${here}/children`);
        if (c.slots && typeof c.slots === 'object') for(const [key,value] of Object.entries(c.slots)) visit(value,`${here}/slots/${key}`);
      });
    }
    visit(design.components,'/components');
    for (const use of uses) {
      const matches=registry.get(use.operationKey) || [];
      traces.push(sanitize({screenId:screen.screenId,screenName:screen.screenName,designVersionNo:screen.designVersionNo,...use,
        api:{method:'POST',endpoint:'/api/gateway/environments/:environment/operations/:operationKey/executions',operationKey:use.operationKey,endpointStatus:'Registered gateway execution route; environment selected at runtime'},
        mappings:matches.map(op=>({operationId:op.operationId,environment:op.environment,procedureName:op.procedureName,parameters:op.parameters || [],resultSets:op.resultSets ?? null})),
        status:matches.length?'mapped':'unresolved',
      }));
    }
  }
  return traces;
}
async function generate(projectId,ctx,projectVersionId=null) {
  const data=await getProjectDesignData(projectId,ctx,projectVersionId);
  const operations=(data.gateway?.operations || []).map(x=>sanitize(x));
  const traceability=buildTraceability(data.screens,operations);
  const snapshotIdentity={projectId,projectVersionId:data.projectVersionId,screenVersions:data.screens.map(s=>({screenId:s.screenId,designVersionNo:s.designVersionNo}))};
  const sourceChecksum=crypto.createHash('sha256').update(JSON.stringify({snapshotIdentity,project:data.project,screens:data.screens,gatewayOperations:operations})).digest('hex');
  return {schemaVersion:2,generatedAt:new Date().toISOString(),source:projectVersionId?'Recorded project design version with current gateway registry':'Current saved screen designs and gateway registry',projectVersionId:data.projectVersionId,sourceChecksum,traceability,project:sanitize(data.project),screens:data.screens.map(s=>({screenId:s.screenId,screenName:s.screenName,status:s.status,designVersionNo:s.designVersionNo,hasDesign:!!s.design,...extract(s.design)})),gatewayOperations:operations,limitations:['SP mappings appear only where declared in saved metadata or gateway registry; underlying implementation is not inferred.','A projectVersionId selects recorded screen designs and project settings; gateway registry definitions remain current and are not historical snapshots.','Missing bindings are not automatically assumed to exist.']};
}
module.exports={generate,extract,buildTraceability};
