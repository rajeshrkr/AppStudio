'use strict';
const express = require('express');
const { z } = require('../../shared/validation/commonSchemas');
const { validate } = require('../../shared/middleware/validate');
const { executeProcedure, executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { dbContext } = require('../../shared/utils/requestContext');
const { adminOnly, managerOnly, checkProject } = require('../../shared/security/projectAccess');
const router = express.Router();
router.use('/releases',require('./componentReleaseRoutes'));
const customizationService = require('./componentCustomizationService');

/** Built-in component editor (Admin): the component, its customization, standard properties / events and code. */
const idParams=z.object({componentId:z.coerce.number().int().positive()});
router.get('/:componentId/editor',adminOnly,validate({params:idParams}),async(req,res)=>{
 res.json(await customizationService.editorData(req.valid.params.componentId,dbContext(req)));
});
/** Saves the customization as a Draft revision (published components are never changed). */
router.put('/:componentId/customization',adminOnly,express.json({limit:'400kb'}),validate({params:idParams}),async(req,res)=>{
 res.json(await customizationService.saveCustomization(req.valid.params.componentId,req.body?.customization,req.user.userId,dbContext(req)));
});
/** The customizations a project's screens use (designer: Inspector properties, events, defaults). */
router.get('/projects/:projectId/customizations',validate({params:z.object({projectId:z.coerce.number().int().positive()})}),async(req,res)=>{
 const projectId=req.valid.params.projectId;await checkProject(req,projectId);
 res.json({customizations:await customizationService.projectCustomizations(projectId,dbContext(req))});
});
const requestBody=z.object({projectId:z.coerce.number().int().positive(),componentName:z.string().trim().min(2).max(120),purpose:z.string().trim().min(5).max(1000),requirements:z.string().trim().min(5).max(8000),thirdPartyPackage:z.string().trim().max(150).optional().nullable()});
const reviewBody=z.object({status:z.enum(['Approved','Rejected']),remarks:z.string().trim().max(1000).optional().nullable(),componentId:z.coerce.number().int().positive().optional().nullable()});
router.get('/requests',async(req,res)=>{
 if(!['Admin','Project Manager'].includes(req.user.role)) return res.status(403).json({error:{message:'Forbidden'}});
 const result=await executeProcedure('MobileCode_ComponentRequest_List_sp',[param.int('UserID',req.user.userId),param.nvarchar('RoleName',req.user.role,50)],dbContext(req));
 res.json({items:result.recordsets[0]||[]});
});
router.post('/requests',managerOnly,validate({body:requestBody}),async(req,res)=>{
 const b=req.valid.body;await checkProject(req,b.projectId,'manage');
 const row=await executeProcedureSingle('MobileCode_ComponentRequest_Create_sp',[
 param.int('ProjectID',b.projectId),param.int('UserID',req.user.userId),param.nvarchar('ComponentName',b.componentName,120),
 param.nvarchar('Purpose',b.purpose,1000),param.nvarchar('Requirements',b.requirements),param.nvarchar('ThirdPartyPackage',b.thirdPartyPackage||null,150)
 ],dbContext(req));res.status(201).json(row);
});
router.post('/requests/:requestId/review',adminOnly,validate({params:z.object({requestId:z.coerce.number().int().positive()}),body:reviewBody}),async(req,res)=>{
 const b=req.valid.body;
 await executeProcedure('MobileCode_ComponentRequest_Review_sp',[
 param.int('ComponentRequestID',req.valid.params.requestId),param.int('AdminUserID',req.user.userId),
 param.nvarchar('Status',b.status,20),param.nvarchar('Remarks',b.remarks||null,1000),param.int('ComponentID',b.componentId||null)
 ],dbContext(req));res.status(204).end();
});

router.get('/', async(req,res)=>{
 const publishedOnly=req.user.role==='Admin' && req.query.all==='1'?false:true;
 const result=await executeProcedure('MobileCode_Component_List_sp',[param.bit('PublishedOnly',publishedOnly)],dbContext(req));
 res.json({items:(result.recordsets[0]||[]).map(r=>({...r,definition:JSON.parse(r.DefinitionJson),DefinitionJson:undefined}))});
});
const revisionBody=z.object({componentKey:z.string().regex(/^[A-Za-z][A-Za-z0-9_]{1,79}$/)}).strict();
router.post('/:componentId/revisions',adminOnly,validate({params:z.object({componentId:z.coerce.number().int().positive()}),body:revisionBody}),async(req,res)=>{
 const row=await executeProcedureSingle('MobileCode_Component_CreateRevision_sp',[
  param.int('SourceComponentID',req.valid.params.componentId),
  param.nvarchar('NewComponentKey',req.valid.body.componentKey,80),
  param.int('CreatedBy',req.user.userId)
 ],dbContext(req));res.status(201).json(row);
});
// Read-only impact preview; never rewrites screen designs or bypasses their save permissions.
const impactBody=z.object({design:z.object({components:z.array(z.any())}).passthrough(),sourceComponentId:z.number().int().positive(),targetComponentId:z.number().int().positive()}).strict();
router.post('/migration-preview',adminOnly,validate({body:impactBody}),async(req,res)=>{
 const {walk,publishedComponents,checkDesignComponents}=require('./componentPolicy');
 const {design,sourceComponentId,targetComponentId}=req.valid.body;
 const rows=await publishedComponents(dbContext(req));
 const target=rows.find(x=>Number(x.ComponentID)===targetComponentId && x.PublishStatus==='Published');
 const source=rows.find(x=>Number(x.ComponentID)===sourceComponentId && x.PublishStatus==='Published');
 if(!source||!target) return res.status(422).json({error:{message:'Source and target must both be published.'}});
 const impacted=walk(design.components).filter(({node})=>node.masterComponentId===sourceComponentId).map(({ptr})=>ptr);
 const compatible=source.AdapterKey===target.AdapterKey && source.SourceType===target.SourceType && target.SourceType!=='ThirdParty';
 const candidate=JSON.parse(JSON.stringify(design));
 if(compatible) for(const {node} of walk(candidate.components)) if(node.masterComponentId===sourceComponentId) node.masterComponentId=targetComponentId;
 const errors=compatible?checkDesignComponents(candidate,rows):[];
 res.json({sourceComponentId,targetComponentId,impactedPaths:impacted,impactedCount:impacted.length,
  compatible,canMigrate:compatible && errors.length===0,errors,
  message:compatible?'Preview only. Save through the existing authorized Screen Designer API after review.':'Adapter or source type mismatch; manual review required.'});
});
router.post('/:componentId/publish',adminOnly,validate({params:z.object({componentId:z.coerce.number().int().positive()})}),async(req,res)=>{
 await executeProcedure('MobileCode_Component_Publish_sp',[param.int('ComponentID',req.valid.params.componentId)],dbContext(req));res.status(204).end();
});
module.exports=router;
