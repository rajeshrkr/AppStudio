'use strict';
const express=require('express');
const {read}=require('../../shared/logging/fileMonitor');
const {checkProject}=require('../../shared/security/projectAccess');
const {AppError}=require('../../shared/errors/AppError');
const router=express.Router();
router.get('/',async(req,res,next)=>{try{
 const kind=req.query.kind==='studio'?'studio':'app';
 if(kind==='studio' && req.user.role!=='Admin')throw AppError.forbidden();
 const projectId=Number(req.query.projectId);
 if(kind==='app'){
  if(!Number.isSafeInteger(projectId)||projectId<1)throw AppError.badRequest('Project ID required');
  await checkProject(req,projectId);
 }
 const userId=req.query.userId?Number(req.query.userId):null;
 if(userId!==null&&(!Number.isSafeInteger(userId)||userId<1))throw AppError.badRequest('Invalid user ID');
 const date=req.query.date||new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw AppError.badRequest('Invalid date');
 // IST calendar days overlap two UTC log files (18:30 UTC to 18:29:59 UTC next day).
 const utcStart=new Date(`${date}T00:00:00+05:30`);
 if(Number.isNaN(utcStart.getTime()))throw AppError.badRequest('Invalid date');
 const nextUtcDay=new Date(utcStart.getTime()+86400000).toISOString().slice(0,10);
 const utcDay=utcStart.toISOString().slice(0,10);
 const limit=Math.min(500,Math.max(1,Number(req.query.limit)||200));
 let items=[...new Set([utcDay,nextUtcDay])].flatMap(day=>read({kind,projectId,date:day,userId,status:req.query.status,limit:500}));
 items=items.filter(row=>{const t=Date.parse(row.timestamp);return Number.isFinite(t)&&t>=utcStart.getTime()&&t<utcStart.getTime()+86400000;});
 items.sort((a,b)=>Date.parse(b.timestamp)-Date.parse(a.timestamp));
 items=items.slice(0,limit);
 // Developer can only see their own activity, even for an authorized project.
 if(req.user.role==='Developer')items=items.filter(x=>x.userId===req.user.userId);
 // Procedure, table and SQL error details are for Admin only; other roles see the error message.
 if(req.user.role!=='Admin')items=items.map(({technical,...rest})=>rest);
 res.json({items,date,kind,projectId:kind==='app'?projectId:null});
}catch(e){next(e)}});

// ---------- call details (request / response of one app call) ----------
const {readCapture}=require('../../shared/logging/fileMonitor');
const captureSettings=require('../appLog/captureSettingsService');
const {DEFAULT_RULES}=require('../../shared/logging/callCapture');
const {dbContext}=require('../../shared/utils/requestContext');
const projectIdOf=(v)=>{const id=Number(v);if(!Number.isSafeInteger(id)||id<1)throw AppError.badRequest('Project ID required');return id;};
router.get('/calls/:correlationId',async(req,res,next)=>{try{
 const projectId=projectIdOf(req.query.projectId);
 await checkProject(req,projectId);
 const date=String(req.query.date||new Date().toISOString().slice(0,10));
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw AppError.badRequest('Invalid date');
 const row=readCapture({projectId,correlationId:req.params.correlationId,date});
 // Same rule as the list: a Developer sees only their own calls.
 if(!row||(req.user.role==='Developer'&&row.userId!==req.user.userId))throw AppError.notFound('No call details were kept for this entry.');
 res.json({correlationId:row.correlationId,timestamp:row.timestamp,...row.capture});
}catch(e){next(e)}});

// ---------- capture settings: Full capture (time-limited) and the project's sensitive fields ----------
const FIELD=/^@?[A-Za-z_][A-Za-z0-9_]{0,63}$/;
router.get('/capture-settings/:projectId',async(req,res,next)=>{try{
 const projectId=projectIdOf(req.params.projectId);
 await checkProject(req,projectId);
 res.json({...await captureSettings.get(projectId,dbContext(req)),defaultRules:DEFAULT_RULES});
}catch(e){next(e)}});
router.put('/capture-settings/:projectId',async(req,res,next)=>{try{
 const projectId=projectIdOf(req.params.projectId);
 if(!['Admin','Project Manager'].includes(req.user.role))throw AppError.forbidden('Only the Admin or the Project Manager changes capture settings.');
 await checkProject(req,projectId);
 const b=req.body||{};const change={action:b.action};
 if(b.action==='StartFull'){
  const minutes=Number(b.minutes);
  if(!Number.isInteger(minutes)||minutes<1||minutes>1440)throw AppError.badRequest('Full capture runs for 1 minute to 24 hours.');
  const appUser=b.appUser==null?'':String(b.appUser).trim();
  if(appUser.length>128)throw AppError.badRequest('App user: at most 128 characters.');
  Object.assign(change,{minutes,appUser:appUser||null});
 }else if(b.action==='SetFields'){
  const list=Array.isArray(b.sensitiveFields)?b.sensitiveFields.map(x=>String(x).trim()).filter(Boolean):null;
  if(!list||list.length>50)throw AppError.badRequest('Give at most 50 field names.');
  const bad=list.find(x=>!FIELD.test(x));
  if(bad)throw AppError.badRequest(`"${bad.slice(0,70)}" is not a field name (letters, digits and _; e.g. MobileNo).`);
  change.sensitiveFields=[...new Set(list)];
 }else if(b.action!=='StopFull')throw AppError.badRequest('Unknown capture setting change.');
 res.json({...await captureSettings.save(projectId,change,req.user.userId,dbContext(req)),defaultRules:DEFAULT_RULES});
}catch(e){next(e)}});
module.exports=router;
