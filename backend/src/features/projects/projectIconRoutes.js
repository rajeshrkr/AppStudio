'use strict';
const express = require('express');
const { z } = require('zod');
const { validate } = require('../../shared/middleware/validate');
const { projectAccess, managerOnly } = require('../../shared/security/projectAccess');
const { executeProcedure, executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { dbContext } = require('../../shared/utils/requestContext');
const router = express.Router({ mergeParams: true });
const params = z.object({ projectId: z.coerce.number().int().positive() });
const addBody = z.object({ iconName: z.string().trim().min(1).max(100).regex(/^[a-z][a-z0-9-]*$/), sourceLibrary: z.literal('bootstrap'), sourceIconName: z.string().trim().min(1).max(120).regex(/^[a-z][a-z0-9-]*$/) });
router.get('/', projectAccess(), validate({ params }), async(req,res)=>{
 const result=await executeProcedure('MobileCode_ProjectIcon_List_sp',[param.int('ProjectID',req.valid.params.projectId)],dbContext(req));
 res.json({items:(result.recordsets[0]||[]).map(r=>({id:r.ProjectIconID,iconName:r.IconName,sourceLibrary:r.SourceLibrary,sourceIconName:r.SourceIconName}))});
});
router.post('/', managerOnly, projectAccess('manage'), validate({params,body:addBody}), async(req,res)=>{
 const {iconName,sourceLibrary,sourceIconName}=req.valid.body;
 const result=await executeProcedureSingle('MobileCode_ProjectIcon_Add_sp',[
  param.int('ProjectID',req.valid.params.projectId),param.nvarchar('IconName',iconName,100),param.nvarchar('SourceLibrary',sourceLibrary,80),param.nvarchar('SourceIconName',sourceIconName,120),param.nvarchar('CreatedBy',String(req.user.userName||req.user.username||req.user.userId),100)
 ],dbContext(req));
 res.status(201).json({id:result.ProjectIconID,iconName:result.IconName,sourceLibrary:result.SourceLibrary,sourceIconName:result.SourceIconName});
});
router.delete('/:iconId',managerOnly,projectAccess('manage'),validate({params:z.object({projectId:z.coerce.number().int().positive(),iconId:z.coerce.number().int().positive()})}),async(req,res)=>{
 const result=await executeProcedureSingle('MobileCode_ProjectIcon_Remove_sp',[param.int('ProjectID',req.valid.params.projectId),param.int('ProjectIconID',req.valid.params.iconId)],dbContext(req));
 if(!result?.Affected) return res.status(404).json({message:'Project icon not found'});
 res.status(204).end();
});
module.exports=router;
