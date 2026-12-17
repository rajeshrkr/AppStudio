'use strict';
const express = require('express');
const crypto = require('crypto');
const { authenticate, requireRole } = require('../../shared/security/authenticate');
const { checkProject } = require('../../shared/security/projectAccess');
const { executeProcedure, param } = require('../../shared/db/procedureClient');
const { dbContext } = require('../../shared/utils/requestContext');
const router = express.Router();
router.use(authenticate, requireRole('Admin','Project Manager','Developer'));
const environments = new Set(['Development','Simulation','Live']);
function id(value) { const n=Number(value); if(!Number.isSafeInteger(n)||n<1) {const e=new Error('Invalid project ID');e.status=400;throw e;}return n; }
function validEnvironment(value, optional=false){if(optional && !value)return null;if(!environments.has(value)){const e=new Error('Invalid environment');e.status=400;throw e;}return value;}
function bad(message){const e=new Error(message);e.status=400;return e;}
router.get('/projects/:projectId/environments',async(req,res,next)=>{try{
 const projectId=id(req.params.projectId);await checkProject(req,projectId);
 const result=await executeProcedure('MobileCode_AppEnvironment_List_sp',[param.int('ProjectID',projectId)],dbContext(req));
 res.json({items:result.recordsets[0]||[]});
}catch(e){next(e)}});
router.put('/projects/:projectId/environments/:environment',async(req,res,next)=>{try{
 const projectId=id(req.params.projectId);await checkProject(req,projectId,'manage');
 const environment=validEnvironment(req.params.environment);const name=String(req.body?.displayName||environment).trim();
 if(!name||name.length>100)throw bad('Invalid display name');
 await executeProcedure('MobileCode_AppEnvironment_Save_sp',[param.int('ProjectID',projectId),param.nvarchar('EnvironmentCode',environment,12),param.nvarchar('DisplayName',name,100),param.bit('IsActive',req.body?.isActive!==false),param.int('UpdatedBy',req.user.userId)],dbContext(req));
 res.json({success:true});
}catch(e){next(e)}});
// Only Administrator can change collection levels; environment never dictates the mode.
router.get('/projects/:projectId/log-policy/:environment',async(req,res,next)=>{try{
 const projectId=id(req.params.projectId);await checkProject(req,projectId);
 const environment=validEnvironment(req.params.environment);
 const result=await executeProcedure('MobileCode_Mon_LogPolicy_Get_sp',[
  param.int('ProjectID',projectId),param.nvarchar('EnvironmentCode',environment,12)],dbContext(req));
 res.json({projectId,environment,policy:(result.recordsets[0]||[])[0]||{LogMode:'Production'}});
}catch(e){next(e)}});
router.put('/projects/:projectId/log-policy/:environment',async(req,res,next)=>{try{
 if(req.user.role!=='Admin'){const e=new Error('Administrator access required');e.status=403;throw e;}
 const projectId=id(req.params.projectId),environment=validEnvironment(req.params.environment);
 const mode=String(req.body?.logMode||'');
 if(!['Deep','Standard','Production'].includes(mode))throw bad('Invalid logging mode');
 const expires=req.body?.expiresOn?new Date(req.body.expiresOn):null;
 if(expires&&(!Number.isFinite(expires.getTime())||expires.getTime()<=Date.now()))throw bad('Invalid expiry');
 const reason=String(req.body?.reason||'').trim().slice(0,500);
 if(expires&&!reason)throw bad('Reason required for temporary override');
 await executeProcedure('MobileCode_Mon_LogPolicy_Save_sp',[
  param.int('ProjectID',projectId),param.nvarchar('EnvironmentCode',environment,12),
  param.nvarchar('LogMode',mode,12),param.dateTime2('ExpiresOn',expires),
  param.nvarchar('ChangeReason',reason||null,500),param.int('UpdatedBy',req.user.userId)],dbContext(req));
 res.json({success:true});
}catch(e){next(e)}});
router.post('/projects/:projectId/events',async(req,res,next)=>{try{
 const projectId=id(req.params.projectId);await checkProject(req,projectId);
 const environment=validEnvironment(req.body?.environment);
 if(req.user.role==='Developer' && environment==='Live')throw bad('Developer live telemetry ingestion is disabled');
 const policyResult=await executeProcedure('MobileCode_Mon_LogPolicy_Get_sp',[
  param.int('ProjectID',projectId),param.nvarchar('EnvironmentCode',environment,12)],dbContext(req));
 const logMode=policyResult.recordsets[0]?.[0]?.LogMode||'Production';
 const events=req.body?.events;
 if(!Array.isArray(events)||events.length<1||events.length>100)throw bad('Expected 1 to 100 events');
 const clean=events.map(x=>{
  if(!x||typeof x!=='object'||Array.isArray(x))throw bad('Invalid event');
  const eventType=String(x.eventType||'').trim();if(!/^[A-Za-z0-9_.-]{1,60}$/.test(eventType))throw bad('Invalid event type');
  const severity=['Info','Warning','Error','Critical'].includes(x.severity)?x.severity:'Info';
  const duration=x.durationMs==null?null:Number(x.durationMs);if(duration!==null&&(!Number.isInteger(duration)||duration<0||duration>86400000))throw bad('Invalid duration');
  const eventId=x.eventId||crypto.randomUUID();if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(eventId))throw bad('Invalid event ID');
  const occurredOn=x.occurredOn?new Date(x.occurredOn):new Date();if(!Number.isFinite(occurredOn.getTime())||Math.abs(Date.now()-occurredOn.getTime())>7*86400000)throw bad('Invalid event timestamp');
  const safeString=(v,max)=>v==null?null:String(v).slice(0,max);
  return {eventId,eventType,severity,sessionId:safeString(x.sessionId,80),traceId:safeString(x.traceId,80),screenId:Number.isSafeInteger(x.screenId)&&x.screenId>0?x.screenId:null,actionId:safeString(x.actionId,80),userId:req.user.userId,buildId:safeString(x.buildId,80),appVersion:safeString(x.appVersion,40),durationMs:duration,httpStatus:Number.isInteger(x.httpStatus)&&x.httpStatus>=100&&x.httpStatus<=599?x.httpStatus:null,errorCode:safeString(x.errorCode,80),resourceType:safeString(x.resourceType,30),resourceValue:Number.isFinite(x.resourceValue)?x.resourceValue:null,resourceUnit:safeString(x.resourceUnit,20),occurredOn:occurredOn.toISOString()};
 });
 const filtered=clean.filter(x=>{
  if(logMode==='Deep')return true;
  if(logMode==='Standard')return x.severity!=='Info'||x.durationMs!=null||x.resourceType!=null;
  return ['Error','Critical'].includes(x.severity)||(x.durationMs!=null&&x.durationMs>=2000);
 });
 if(filtered.length===0)return res.status(202).json({accepted:0,filtered:clean.length,logMode});
 const result=await executeProcedure('MobileCode_Mon_Event_Batch_sp',[param.int('ProjectID',projectId),param.nvarchar('EnvironmentCode',environment,12),param.nvarchar('SourceType','Studio',12),param.nvarchar('EventsJson',JSON.stringify(filtered),-1)],dbContext(req));
 res.status(202).json({accepted:filtered.length,filtered:clean.length-filtered.length,logMode,inserted:result.recordsets[0]?.[0]?.Inserted??null});
}catch(e){next(e)}});
router.get('/projects/:projectId/events',async(req,res,next)=>{try{
 const projectId=id(req.params.projectId);await checkProject(req,projectId);
 const environment=validEnvironment(req.query.environment,true);
 const limit=Math.min(500,Math.max(1,Number(req.query.limit)||100));
 const result=await executeProcedure('MobileCode_Mon_Event_List_sp',[param.int('ProjectID',projectId),param.nvarchar('EnvironmentCode',environment,12),param.int('Limit',limit),param.nvarchar('TraceID',req.query.traceId?String(req.query.traceId).slice(0,80):null,80)],dbContext(req));
 let items=result.recordsets[0]||[];if(req.user.role==='Developer')items=items.filter(x=>x.UserID===req.user.userId&&x.EnvironmentCode!=='Live');
 res.json({items});
}catch(e){next(e)}});
router.get('/projects/:projectId/summary',async(req,res,next)=>{try{
 const projectId=id(req.params.projectId);await checkProject(req,projectId);
 const environment=validEnvironment(req.query.environment,true);
 if(req.user.role==='Developer')throw bad('Aggregate project telemetry requires Project Manager access');
 const result=await executeProcedure('MobileCode_Mon_Event_Summary_sp',[param.int('ProjectID',projectId),param.nvarchar('EnvironmentCode',environment,12)],dbContext(req));
 res.json({items:result.recordsets[0]||[]});
}catch(e){next(e)}});
module.exports=router;
