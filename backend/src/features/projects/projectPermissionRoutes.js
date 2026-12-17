'use strict';
const express=require('express');
const {z}=require('zod');
const {validate}=require('../../shared/middleware/validate');
const {managerOnly,projectAccess}=require('../../shared/security/projectAccess');
const {executeProcedure,executeProcedureSingle,param}=require('../../shared/db/procedureClient');
const {dbContext}=require('../../shared/utils/requestContext');
const {normalizeLocationPolicy,validateLocationPolicy,normalizeAppTheme,appThemeErrors,normalizeAppVariables,appVariableErrors}=require('rnlcs-generator');
const router=express.Router({mergeParams:true});
const names=['camera','location','backgroundLocation','contacts','notifications','gallery','microphone','biometrics','phoneDialer'];
// A missing key reads as false: settings stored before a permission existed (e.g. biometrics, phoneDialer)
// are sent back as-is by the App Theme / App Variables saves and must still validate.
const permissions=z.object(Object.fromEntries(names.map(k=>[k,z.boolean().default(false)]))).strict();
// locationPolicy (Increment 76): checked by the shared rules in rnlcs-generator, then stored normalized.
const body=z.object({permissions,orientation:z.enum(['portrait','landscape','default']).default('portrait'),reasons:z.record(z.string().trim().max(240)).default({}),locationPolicy:z.unknown().optional(),appTheme:z.unknown().optional(),appVariables:z.unknown().optional()}).strict();
const params=z.object({projectId:z.coerce.number().int().positive()});
const defaults={permissions:Object.fromEntries(names.map(k=>[k,false])),orientation:'portrait',reasons:{}};
router.get('/',projectAccess(),validate({params}),async(req,res,next)=>{
 try{const r=await executeProcedureSingle('MobileCode_ProjectPermission_Get_sp',[param.int('ProjectID',req.valid.params.projectId)],dbContext(req));res.json({settings:r?JSON.parse(r.SettingsJson):defaults});}catch(e){next(e);}
});
router.put('/',managerOnly,projectAccess('manage'),validate({params,body}),async(req,res,next)=>{
 try{
 const settings=req.valid.body;
 if(settings.permissions.backgroundLocation&&!settings.permissions.location) return res.status(400).json({message:'Background location requires foreground location.'});
 if(settings.permissions.backgroundLocation&&!settings.reasons.backgroundLocation?.trim()) return res.status(400).json({message:'Background location needs an explanation.'});
 const locationErrors=validateLocationPolicy(settings.locationPolicy,settings.permissions,{requireProcedures:false});
 if(locationErrors.length) return res.status(400).json({error:{code:'VALIDATION_ERROR',message:locationErrors[0].message,details:locationErrors}});
 if(settings.locationPolicy!==undefined) settings.locationPolicy=normalizeLocationPolicy(settings.locationPolicy);
 // App Theme (Increment 79): the PM's look for the whole app.
 const themeErrors=appThemeErrors(settings.appTheme);
 if(themeErrors.length) return res.status(400).json({error:{code:'VALIDATION_ERROR',message:themeErrors[0].message,details:themeErrors}});
 if(settings.appTheme!==undefined&&settings.appTheme!==null) settings.appTheme=normalizeAppTheme(settings.appTheme);
 // App variables (Increment 81): checked by the shared rules; a save without them keeps the stored list.
 const variableErrors=appVariableErrors(settings.appVariables);
 if(variableErrors.length) return res.status(400).json({error:{code:'VALIDATION_ERROR',message:variableErrors[0].message,details:variableErrors}});
 if(settings.appVariables===undefined){
  const stored=await executeProcedureSingle('MobileCode_ProjectPermission_Get_sp',[param.int('ProjectID',req.valid.params.projectId)],dbContext(req));
  const previous=stored?JSON.parse(stored.SettingsJson):null;
  if(previous&&Array.isArray(previous.appVariables)) settings.appVariables=previous.appVariables;
 }
 if(settings.appVariables!==undefined&&settings.appVariables!==null) settings.appVariables=normalizeAppVariables(settings.appVariables);
 await executeProcedure('MobileCode_ProjectPermission_Save_sp',[param.int('ProjectID',req.valid.params.projectId),param.nvarchar('SettingsJson',JSON.stringify(settings),-1),param.int('UpdatedBy',req.user.userId)],dbContext(req));
 res.json({settings});
 }catch(e){next(e);}
});
module.exports=router;
