'use strict';
const express = require('express');
const { z } = require('../../shared/validation/commonSchemas');
const { validate } = require('../../shared/middleware/validate');
const { executeProcedure, executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { dbContext } = require('../../shared/utils/requestContext');
const { adminOnly, managerOnly, checkProject } = require('../../shared/security/projectAccess');
const router = express.Router();
const projectParams=z.object({projectId:z.coerce.number().int().positive()});
router.get('/',async(req,res)=>{
 const r=await executeProcedure('MobileCode_ComponentRelease_List_sp',[],dbContext(req));
 res.json({items:r.recordsets[0]||[]});
});
router.post('/',adminOnly,validate({body:z.object({versionLabel:z.string().trim().min(1).max(40),releaseNotes:z.string().max(1000).optional().nullable()}).strict()}),async(req,res)=>{
 const b=req.valid.body;
 const row=await executeProcedureSingle('MobileCode_ComponentRelease_Publish_sp',[
  param.nvarchar('VersionLabel',b.versionLabel,40),param.nvarchar('ReleaseNotes',b.releaseNotes||null,1000),param.int('PublishedBy',req.user.userId)
 ],dbContext(req));res.status(201).json(row);
});
router.get('/:releaseId/items',validate({params:z.object({releaseId:z.coerce.number().int().positive()})}),async(req,res)=>{
 const r=await executeProcedure('MobileCode_ComponentRelease_Items_sp',[param.int('ReleaseID',req.valid.params.releaseId)],dbContext(req));
 res.json({items:(r.recordsets[0]||[]).map(x=>({...x,definition:JSON.parse(x.DefinitionJson),DefinitionJson:undefined}))});
});
router.get('/projects/:projectId',validate({params:projectParams}),async(req,res)=>{
 const id=req.valid.params.projectId;await checkProject(req,id,'read');
 const r=await executeProcedure('MobileCode_ProjectComponentRelease_Get_sp',[param.int('ProjectID',id)],dbContext(req));
 res.json({assignment:r.recordsets[0]?.[0]||null});
});
router.put('/projects/:projectId',managerOnly,validate({params:projectParams,body:z.object({releaseId:z.number().int().positive()}).strict()}),async(req,res)=>{
 const id=req.valid.params.projectId;await checkProject(req,id,'manage');
 await executeProcedure('MobileCode_ProjectComponentRelease_Set_sp',[
  param.int('ProjectID',id),param.int('ReleaseID',req.valid.body.releaseId),param.int('ChangedBy',req.user.userId)
 ],dbContext(req));res.status(204).end();
});
module.exports=router;
