'use strict';
const express = require('express');
const { z } = require('../../shared/validation/commonSchemas');
const { validate } = require('../../shared/middleware/validate');
const { executeProcedure, executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { dbContext } = require('../../shared/utils/requestContext');
const { adminOnly, managerOnly, checkProject, checkScreen } = require('../../shared/security/projectAccess');
const { hashPassword } = require('../auth/authService');
const exportService = require('../exports/exportService');
const codeChanges = require('../codeChanges/codeChangeService');
const { AppError } = require('../../shared/errors/AppError');
const router = express.Router();
const id = z.coerce.number().int().positive();
const userBody = z.object({ userName:z.string().trim().min(2).max(100),displayName:z.string().trim().min(2).max(150),password:z.string().min(8).max(200),role:z.enum(['Admin','Project Manager','Developer']) });
const assignment = z.object({ userId:id });
// A Studio project, or an external app version (Increment 95) with the eas.json profile to build.
const buildBody = z.object({ projectId:id.optional(), externalAppVersionId:id.optional(), easProfile:z.string().trim().min(1).max(60).regex(/^[A-Za-z0-9._-]+$/).optional(), remarks:z.string().max(1000).optional().nullable() })
  .refine((b)=>Boolean(b.projectId)!==Boolean(b.externalAppVersionId),{message:'Choose a project or an external app version.'})
  .refine((b)=>!b.externalAppVersionId||Boolean(b.easProfile),{message:'Choose the build profile of the app version.'});
const reviewBody = z.object({ status:z.enum(['Approved','Rejected']),remarks:z.string().max(1000).optional().nullable() });
const paramsProject = z.object({ projectId:id });
const paramsScreen = z.object({ screenId:id });
const paramsBuild = z.object({ buildRequestId:id });
router.get('/users', adminOnly, async (req,res) => {
 const result=await executeProcedure('MobileCode_User_List_sp',[],dbContext(req));res.json({items:result.recordsets[0]||[]});
});
/** Developers a Project Manager can assign: active Developers, id and names only (no other user data). */
router.get('/developers', managerOnly, async (req,res) => {
 const result=await executeProcedure('MobileCode_User_List_sp',[],dbContext(req));
 const items=(result.recordsets[0]||[]).filter(u=>u.RoleName==='Developer'&&(u.IsActive===true||u.IsActive===1)).map(u=>({UserID:u.UserID,UserName:u.UserName,DisplayName:u.DisplayName}));
 res.json({items});
});
router.post('/users', adminOnly, validate({body:userBody}), async (req,res) => {
 const b=req.valid.body;
 const row=await executeProcedureSingle('MobileCode_User_Createsp',[
  param.nvarchar('UserName',b.userName,100),param.nvarchar('DisplayName',b.displayName,150),
  param.nvarchar('PasswordHash',await hashPassword(b.password),255),param.nvarchar('RoleName',b.role,50),
  param.nvarchar('CreatedBy',req.user.userName,100)
 ],dbContext(req));res.status(201).json(row);
});
router.get('/projects/:projectId/managers',adminOnly,validate({params:paramsProject}),async(req,res)=>{
 const r=await executeProcedure('MobileCode_Role_ProjectManagers_sp',[param.int('ProjectID',req.valid.params.projectId)],dbContext(req));res.json({items:r.recordsets[0]||[]});
});
router.post('/projects/:projectId/managers',adminOnly,validate({params:paramsProject,body:assignment}),async(req,res)=>{
 await executeProcedure('MobileCode_Role_AssignProjectManager_sp',[param.int('ProjectID',req.valid.params.projectId),param.int('UserID',req.valid.body.userId)],dbContext(req));res.status(204).end();
});
router.get('/projects/:projectId/developers',managerOnly,validate({params:paramsProject}),async(req,res)=>{
 await checkProject(req,req.valid.params.projectId,'manage');
 const r=await executeProcedure('MobileCode_Role_ProjectDevelopers_sp',[param.int('ProjectID',req.valid.params.projectId)],dbContext(req));res.json({items:r.recordsets[0]||[]});
});
router.post('/projects/:projectId/developers',managerOnly,validate({params:paramsProject,body:assignment}),async(req,res)=>{
 await checkProject(req,req.valid.params.projectId,'manage');
 await executeProcedure('MobileCode_Role_AssignProjectDeveloper_sp',[param.int('ProjectID',req.valid.params.projectId),param.int('UserID',req.valid.body.userId)],dbContext(req));res.status(204).end();
});
router.get('/screens/:screenId/developers',managerOnly,validate({params:paramsScreen}),async(req,res)=>{
 await checkScreen(req,req.valid.params.screenId,'manage');
 const r=await executeProcedure('MobileCode_Role_ScreenDevelopers_sp',[param.int('ScreenID',req.valid.params.screenId)],dbContext(req));res.json({items:r.recordsets[0]||[]});
});
router.post('/screens/:screenId/developers',managerOnly,validate({params:paramsScreen,body:assignment}),async(req,res)=>{
 await checkScreen(req,req.valid.params.screenId,'manage');
 await executeProcedure('MobileCode_Role_AssignScreenDeveloper_sp',[param.int('ScreenID',req.valid.params.screenId),param.int('UserID',req.valid.body.userId)],dbContext(req));res.status(204).end();
});
router.get('/build-requests',async(req,res)=>{
 if(req.user.role==='Developer') return res.status(403).json({message:'Forbidden'});
 const r=await executeProcedure('MobileCode_BuildRequest_List_sp',[param.int('UserID',req.user.userId),param.nvarchar('RoleName',req.user.role,50)],dbContext(req));res.json({items:r.recordsets[0]||[]});
});
router.post('/build-requests',managerOnly,validate({body:buildBody}),async(req,res)=>{
 const b=req.valid.body;
 if(b.projectId) await checkProject(req,b.projectId,'manage'); // external apps: the procedure checks the app's managers
 if(b.projectId){
  // Code changes (files changed by hand after download) must still fit the Studio's app before a build is requested.
  const loaded=await codeChanges.getSet(b.projectId,dbContext(req));
  if(loaded){
   const conflicts=codeChanges.findConflicts(loaded.files,await exportService.generateCurrent(b.projectId,dbContext(req)));
   if(conflicts.length) throw new AppError(409,'CODE_CHANGES_CONFLICT',`The project's code changes conflict with the current app (${conflicts.map((c)=>c.path).join(', ')}). Resolve them in the project's Code Changes tab, then request the build.`,conflicts.map((c)=>({field:c.path,message:c.reason})));
  }
 }
 const r=await executeProcedureSingle('MobileCode_BuildRequest_Create_sp',[param.int('ProjectID',b.projectId||null),param.int('UserID',req.user.userId),param.nvarchar('Remarks',b.remarks||null,1000),param.int('ExternalAppVersionID',b.externalAppVersionId||null),param.nvarchar('EasProfile',b.easProfile||null,60)],dbContext(req));res.status(201).json(r);
});
router.post('/build-requests/:buildRequestId/review',adminOnly,validate({params:paramsBuild,body:reviewBody}),async(req,res)=>{
 await executeProcedure('MobileCode_BuildRequest_Review_sp',[param.int('BuildRequestID',req.valid.params.buildRequestId),param.int('AdminUserID',req.user.userId),param.nvarchar('Status',req.valid.body.status,20),param.nvarchar('Remarks',req.valid.body.remarks||null,1000)],dbContext(req));res.status(204).end();
});
// Each build attempt is independently logged; approval is never overwritten by technical build state.
router.get('/build-requests/:buildRequestId/history',validate({params:paramsBuild}),async(req,res)=>{
 if(req.user.role==='Developer') return res.status(403).json({message:'Forbidden'});
 const r=await executeProcedure('MobileCode_BuildRequest_History_sp',[param.int('BuildRequestID',req.valid.params.buildRequestId),param.int('UserID',req.user.userId),param.nvarchar('RoleName',req.user.role,50)],dbContext(req));
 res.json({attempts:r.recordsets[0]||[],logs:r.recordsets[1]||[]});
});
router.post('/build-requests/:buildRequestId/build',adminOnly,validate({params:paramsBuild}),async(req,res)=>{
 const id=req.valid.params.buildRequestId;
 // Build ZIP generates a Studio project; an external app's source is its uploaded version (External Apps page).
 const listed=(await executeProcedure('MobileCode_BuildRequest_List_sp',[param.int('UserID',req.user.userId),param.nvarchar('RoleName',req.user.role,50)],dbContext(req))).recordsets[0]||[];
 const request=listed.find((x)=>Number(x.BuildRequestID)===Number(id));
 if(request&&request.SourceKind==='External') return res.status(400).json({error:{code:'EXTERNAL_APP_ZIP',message:'This is an external app: download its uploaded version from External Apps, or use Build APK.'}});
 const row=await executeProcedureSingle('MobileCode_BuildRequest_Start_sp',[param.int('BuildRequestID',id),param.int('AdminUserID',req.user.userId)],dbContext(req));
 const log=async(step,level,message)=>executeProcedure('MobileCode_BuildRequest_Log_sp',[param.int('AttemptID',row.AttemptID),param.nvarchar('StepCode',step,60),param.nvarchar('LogLevel',level,12),param.nvarchar('Message',message,2000)],dbContext(req));
 try {
  await log('START','INFO','Build attempt started; approval verified and development checks passed.');
  await log('EXPORT','INFO','Generating project source ZIP.');
  const out=await exportService.exportProject(row.ProjectID,req.user,{...dbContext(req),clientIp:req.ip},null,{codeChanges:{setId:row.CodeChangeSetID||null,mode:'build'}});
  if(out.codeChanges) await log('CHANGES','INFO',`Code changes ${out.codeChanges.setId} applied: ${out.codeChanges.applied.length} file(s), ${out.codeChanges.packages.length} package change(s).`);
  await log('EXPORT','SUCCESS','Source ZIP generated successfully.');
  await executeProcedure('MobileCode_BuildRequest_Finish_sp',[param.int('BuildRequestID',id),param.int('AttemptID',row.AttemptID),param.bit('Succeeded',true),param.nvarchar('ErrorMessage',null,2000)],dbContext(req));
  res.set({'Content-Type':'application/zip','Content-Disposition':`attachment; filename="${out.fileName}"`,'X-Content-Checksum':out.checksum});
  res.send(out.buffer);
 } catch(error) {
  const safeMessage=String(error?.message||'Build generation failed').slice(0,1900).replace(/(?:password|token|secret|connectionstring)\s*[:=]\s*\S+/gi,'[redacted]');
  try {await log('ERROR','ERROR',safeMessage);} catch { /* retain original error */ }
  try {await executeProcedure('MobileCode_BuildRequest_Finish_sp',[param.int('BuildRequestID',id),param.int('AttemptID',row.AttemptID),param.bit('Succeeded',false),param.nvarchar('ErrorMessage',safeMessage,2000)],dbContext(req));} catch { /* retain original error */ }
  throw error;
 }
});
module.exports=router;
