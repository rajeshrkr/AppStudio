'use strict';
const express = require('express');
const { authenticate, requireRole } = require('../../shared/security/authenticate');
const { checkProject } = require('../../shared/security/projectAccess');
const { executeProcedure, param } = require('../../shared/db/procedureClient');
const { dbContext } = require('../../shared/utils/requestContext');
const { AppError } = require('../../shared/errors/AppError');
const registry = require('../gateway/registryService');
const { recordCall } = require('../appLog/callRecorder');
const router = express.Router();
router.use(authenticate);
const validId = (v) => Number.isSafeInteger(Number(v)) && Number(v)>0;
router.get('/:projectId/available',requireRole('Project Manager'),async(req,res)=>{
 if(!validId(req.params.projectId)) throw AppError.badRequest('Invalid project ID');
 await checkProject(req,req.params.projectId,'manage');
 res.json(await registry.listOperations({},dbContext(req)));
});
router.get('/:projectId/mappings',requireRole('Project Manager','Developer'),async(req,res)=>{
 if(!validId(req.params.projectId)) throw AppError.badRequest('Invalid project ID');
 await checkProject(req,req.params.projectId);
 const result=await executeProcedure('MobileCode_ProjectSqlObjectMap_Listsp',[param.int('ProjectID',Number(req.params.projectId))],dbContext(req));
 res.json({items:result.recordsets[0]||[]});
});
router.post('/:projectId/mappings',requireRole('Project Manager'),async(req,res)=>{
 const {operationId,dataSourceName,connectionId}=req.body||{};
 if(!validId(req.params.projectId)||!validId(operationId)||typeof dataSourceName!=='string'||!/^[-_a-zA-Z0-9 ]{1,100}$/.test(dataSourceName.trim())) throw AppError.badRequest('Invalid mapping input');
 if(connectionId!=null&&connectionId!==''&&!validId(connectionId)) throw AppError.badRequest('Invalid connection ID');
 await checkProject(req,req.params.projectId,'manage');
 const result=await executeProcedure('MobileCode_ProjectSqlObjectMap_Savesp',[
 param.int('ProjectID',Number(req.params.projectId)),param.int('OperationID',Number(operationId)),param.nvarchar('DataSourceName',dataSourceName.trim(),100),param.int('UserID',req.user.userId),
 param.int('ConnectionID',connectionId?Number(connectionId):null)
 ],dbContext(req));
 res.status(201).json({items:result.recordsets[0]||[]});
});
router.delete('/:projectId/mappings/:operationId',requireRole('Project Manager'),async(req,res)=>{
 if(!validId(req.params.projectId)||!validId(req.params.operationId)) throw AppError.badRequest('Invalid ID');
 await checkProject(req,req.params.projectId,'manage');
 await executeProcedure('MobileCode_ProjectSqlObjectMap_Removesp',[param.int('ProjectID',Number(req.params.projectId)),param.int('OperationID',Number(req.params.operationId))],dbContext(req));
 res.status(204).end();
});

// Project-scoped SQL Server connection setup and stored procedure discovery.
const {z}=require('../../shared/validation/commonSchemas');
const {validate}=require('../../shared/middleware/validate');
const connections=require('./projectSqlConnectionService');
const connBody=z.object({dataSourceName:z.string().trim().min(2).max(100).regex(/^[a-zA-Z0-9_ -]+$/),server:z.string().trim().min(1).max(255),port:z.coerce.number().int().min(1).max(65535).default(1433),database:z.string().trim().min(1).max(128),user:z.string().trim().min(1).max(128),password:z.string().min(1).max(512),encrypt:z.boolean().default(true),trustServerCertificate:z.boolean().default(false)}).strict();
const projectGuard=async(req)=>{if(!validId(req.params.projectId))throw AppError.badRequest('Invalid project ID');await checkProject(req,req.params.projectId,'manage');};
router.get('/:projectId/connections',requireRole('Project Manager'),async(req,res)=>{await projectGuard(req);res.json({items:await connections.list(req,Number(req.params.projectId))});});
router.post('/:projectId/connections/test',requireRole('Project Manager'),validate({body:connBody}),async(req,res)=>{await projectGuard(req);res.json(await connections.testAndDiscover(req.valid.body,'test'));});
router.post('/:projectId/connections',requireRole('Project Manager'),validate({body:connBody}),async(req,res)=>{await projectGuard(req);const saved=await connections.save(req,Number(req.params.projectId),req.valid.body);await require('../gateway/businessDbClient').closeProjectPools(Number(req.params.projectId));res.status(201).json(saved);});
router.put('/:projectId/connections/:connectionId',requireRole('Project Manager'),validate({body:connBody}),async(req,res)=>{await projectGuard(req);if(!validId(req.params.connectionId))throw AppError.badRequest('Invalid connection ID');const saved=await connections.update(req,Number(req.params.projectId),Number(req.params.connectionId),req.valid.body);await require('../gateway/businessDbClient').closeProjectPools(Number(req.params.projectId));res.json(saved);});
router.delete('/:projectId/connections/:connectionId',requireRole('Project Manager'),async(req,res)=>{await projectGuard(req);if(!validId(req.params.connectionId))throw AppError.badRequest('Invalid connection ID');await connections.remove(req,Number(req.params.projectId),Number(req.params.connectionId));await require('../gateway/businessDbClient').closeProjectPools(Number(req.params.projectId));res.status(204).end();});
router.get('/:projectId/connections/:connectionId/procedures',requireRole('Project Manager'),async(req,res)=>{await projectGuard(req);if(!validId(req.params.connectionId))throw AppError.badRequest('Invalid connection ID');res.json(await connections.discoverSaved(req,Number(req.params.projectId),Number(req.params.connectionId)));});


// Direct project procedure allowlist. Metadata is maintained only through stored procedures.
const allowedSchema=require('zod').z.object({connectionId:require('zod').z.coerce.number().int().positive(),schema:require('zod').z.string().min(1).max(128).regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/),procedure:require('zod').z.string().min(1).max(128).regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/)}).strict();
router.get('/:projectId/connections/:connectionId/procedure-code',requireRole('Project Manager'),async(req,res)=>{
 await projectGuard(req);
 if(!validId(req.params.connectionId))throw AppError.badRequest('Invalid connection ID');
 const {schema,procedure}=req.query;
 if(typeof schema!=='string'||!schema.length||schema.length>128||typeof procedure!=='string'||!procedure.length||procedure.length>128)throw AppError.badRequest('Invalid procedure name');
 res.set('Cache-Control','no-store');
 res.json(await connections.describeProcedure(req,Number(req.params.projectId),Number(req.params.connectionId),schema,procedure,{includeDefinition:true}));
});
router.get('/:projectId/allowed-procedures',requireRole('Project Manager','Developer'),async(req,res)=>{
 if(!validId(req.params.projectId))throw AppError.badRequest('Invalid project ID');
 await checkProject(req,req.params.projectId);
 const r=await executeProcedure('MobileCode_ProjectAllowedProcedure_List_sp',[param.int('ProjectID',Number(req.params.projectId))],dbContext(req));res.json({items:r.recordsets[0]||[]});
});
// Assigned developers can inspect metadata for already-allowed procedures only.
router.get('/:projectId/allowed-procedures/:allowedId/metadata',requireRole('Project Manager','Developer'),async(req,res)=>{
 if(!validId(req.params.projectId)||!validId(req.params.allowedId))throw AppError.badRequest('Invalid ID');
 await checkProject(req,req.params.projectId);
 const r=await executeProcedure('MobileCode_ProjectAllowedProcedure_List_sp',[param.int('ProjectID',Number(req.params.projectId))],dbContext(req));
 const row=(r.recordsets[0]||[]).find(x=>Number(x.AllowedProcedureID)===Number(req.params.allowedId));
 if(!row)throw AppError.forbidden();
 const catalog=await connections.discoverSaved(req,Number(req.params.projectId),Number(row.ConnectionID));
 const proc=(catalog.items||[]).find(x=>x.schema===row.SchemaName&&x.name===row.ProcedureName);
 if(!proc)throw AppError.badRequest('Allowed procedure is not available on the active SQL connection.');
 // Parameter list (metadata only) for "Generate form from stored procedure".
 const parameters=await connections.describeProcedure(req,Number(req.params.projectId),Number(row.ConnectionID),row.SchemaName,row.ProcedureName);
 res.json({procedure:proc,connectionId:row.ConnectionID,parameters});
});
// Development-only explicit test of an allowed project procedure. Never run on production connections.
router.post(['/:projectId/allowed-procedures/:allowedId/test','/:projectId/allowed-procedures/:allowedId/execute'],requireRole('Project Manager','Developer'),async(req,res)=>{
 if(!validId(req.params.projectId)||!validId(req.params.allowedId))throw AppError.badRequest('Invalid ID');
 await checkProject(req,req.params.projectId);
 // Design time (/test: SP Workspace, detail and dropdown setup) always runs the procedure directly on the development
 // database with rollback, whatever the execution mode. Run time (/execute: Preview) follows Project > Execution Mode;
 // in Generic API mode it goes through the company API (Development).
 const genericApi=require('../genericApi/genericApiService');
 // Preview simulates the app session: the user from the Preview login and a Preview device fill @UserID / @DeviceID
 // (the Studio user is trusted here; installed apps get them from their session only).
 const pid=req.body?.previewIdentity;
 const identity=req.path.endsWith('/execute')&&pid&&typeof pid==='object'
  ?{userId:typeof pid.userId==='string'||typeof pid.userId==='number'?String(pid.userId).slice(0,128):null,deviceId:`PREVIEW-${req.user.userName||req.user.userId}`.slice(0,128)}
  :null;
 // Preview runs (/execute) are app calls: App Monitor keeps their parameters and results (Development).
 const previewRun=req.path.endsWith('/execute'), startedAt=Date.now();
 if(previewRun)req.monitorProjectId=Number(req.params.projectId);
 const capture=async(row,call)=>{if(previewRun)await recordCall(req,{projectId:Number(req.params.projectId),environment:'development',operation:row?`${row.SchemaName}.${row.ProcedureName}`:null,appUser:identity?.userId||req.user.userName,parameters:req.body?.inputs||{},startedAt,...call});};
 const run=async(row,mode,fn)=>{try{const result=await fn();await capture(row,{mode,result,durationMs:result?.durationMs});return result;}catch(e){await capture(row,{mode,error:{code:e.code,message:e.message}});throw e;}};
 if(req.path.endsWith('/execute')&&await genericApi.executionMode(req,Number(req.params.projectId))==='GENERIC_API'){
  if(req.body?.confirmWrite!==true)throw new AppError(409,'CONFIRMATION_REQUIRED','Confirm Development procedure execution; it may change data.');
  const row=await genericApi.findAllowedProcedure(req,Number(req.params.projectId),{allowedProcedureId:Number(req.params.allowedId)});
  if(!row)throw AppError.forbidden();
  const result=await run(row,'Generic API',()=>genericApi.executeAllowed(req,Number(req.params.projectId),row,req.body?.inputs||{},'Development',{identity}));
  return res.json({...result,warning:'Executed through the Generic API (Development).'});
 }
 if(process.env.RNLCS_ENABLE_SQL_TEST !== 'true')throw new AppError(403,'TEST_DISABLED','Enable SQL tests only against an isolated development database (RNLCS_ENABLE_SQL_TEST=true).');
 const persist=req.path.endsWith('/execute');
 if(persist && req.body?.confirmWrite!==true)throw new AppError(409,'CONFIRMATION_REQUIRED','Confirm Development procedure execution; it may change data.');
 const projectId=Number(req.params.projectId), allowedId=Number(req.params.allowedId);
 const r=await executeProcedure('MobileCode_ProjectAllowedProcedure_List_sp',[param.int('ProjectID',projectId)],dbContext(req));
 const row=(r.recordsets[0]||[]).find(x=>Number(x.AllowedProcedureID)===allowedId);
 if(!row)throw AppError.forbidden();
 const inputs=req.body?.inputs;
 if(!inputs||typeof inputs!=='object'||Array.isArray(inputs)||Object.keys(inputs).length>30)throw AppError.badRequest('Invalid test inputs');
 const result=await run(row,'Direct SP',()=>require('./projectSqlTestService').run(req,projectId,row,inputs,{persist,identity}));
 res.json(result);
});
router.post('/:projectId/allowed-procedures',requireRole('Project Manager'),validate({body:allowedSchema}),async(req,res)=>{
 await projectGuard(req);const b=req.valid.body;
 const catalog=await connections.discoverSaved(req,Number(req.params.projectId),b.connectionId);
 if(!catalog.items.some(p=>p.schema===b.schema&&p.name===b.procedure))throw AppError.badRequest('Stored procedure not found on selected project SQL connection.');
 await executeProcedure('MobileCode_ProjectAllowedProcedure_Save_sp',[param.int('ProjectID',Number(req.params.projectId)),param.int('ConnectionID',b.connectionId),param.nvarchar('SchemaName',b.schema,128),param.nvarchar('ProcedureName',b.procedure,128),param.int('ChangedBy',req.user.userId)],dbContext(req));res.status(201).json({allowed:true});
});
router.delete('/:projectId/allowed-procedures',requireRole('Project Manager'),validate({body:allowedSchema}),async(req,res)=>{
 await projectGuard(req);const b=req.valid.body;
 await executeProcedure('MobileCode_ProjectAllowedProcedure_Remove_sp',[param.int('ProjectID',Number(req.params.projectId)),param.int('ConnectionID',b.connectionId),param.nvarchar('SchemaName',b.schema,128),param.nvarchar('ProcedureName',b.procedure,128)],dbContext(req));res.status(204).end();
});

module.exports=router;
