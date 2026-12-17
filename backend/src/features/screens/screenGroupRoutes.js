'use strict';
const express = require('express');
const { z } = require('zod');
const { executeProcedure, executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { dbContext } = require('../../shared/utils/requestContext');
const { managerOnly, projectAccess } = require('../../shared/security/projectAccess');
const router = express.Router({ mergeParams: true });
const id = z.coerce.number().int().positive();
const groupBody = z.object({ groupName:z.string().trim().min(1).max(100),displayOrder:z.number().int().min(0).max(100000).default(0),parentGroupId:id.nullable().optional().default(null) });
const assignmentBody = z.object({screenGroupId:id.nullable()});
const wrap = (fn) => (req,res,next) => Promise.resolve(fn(req,res)).catch(next);
router.use(projectAccess());
router.get('/',wrap(async(req,res)=>{
 const projectId=id.parse(req.params.projectId);
 const {recordsets}=await executeProcedure('MobileCode_ScreenGroup_Listsp',[param.int('ProjectID',projectId)],dbContext(req));
 res.json({groups:(recordsets[0]||[]).map(r=>({id:r.ScreenGroupID,name:r.GroupName,order:r.DisplayOrder,parentId:r.ParentGroupID,count:r.ScreenCount})),screens:(recordsets[1]||[]).map(r=>({id:r.ScreenID,name:r.ScreenName,groupId:r.ScreenGroupID,status:r.Status}))});
}));
router.post('/',managerOnly,projectAccess('manage'),wrap(async(req,res)=>{
 const b=groupBody.parse(req.body); const row=await executeProcedureSingle('MobileCode_ScreenGroup_Savesp',[param.int('ProjectID',id.parse(req.params.projectId)),param.int('ScreenGroupID',null),param.nvarchar('GroupName',b.groupName,100),param.int('DisplayOrder',b.displayOrder),param.int('ParentGroupID',b.parentGroupId)],dbContext(req));
 res.status(201).json({id:row.ScreenGroupID,name:row.GroupName,order:row.DisplayOrder,parentId:row.ParentGroupID});
}));
router.put('/:groupId',managerOnly,projectAccess('manage'),wrap(async(req,res)=>{
 const b=groupBody.parse(req.body); const row=await executeProcedureSingle('MobileCode_ScreenGroup_Savesp',[param.int('ProjectID',id.parse(req.params.projectId)),param.int('ScreenGroupID',id.parse(req.params.groupId)),param.nvarchar('GroupName',b.groupName,100),param.int('DisplayOrder',b.displayOrder),param.int('ParentGroupID',b.parentGroupId)],dbContext(req));
 res.json({id:row.ScreenGroupID,name:row.GroupName,order:row.DisplayOrder,parentId:row.ParentGroupID});
}));
router.delete('/:groupId',managerOnly,projectAccess('manage'),wrap(async(req,res)=>{
 await executeProcedure('MobileCode_ScreenGroup_Deletesp',[param.int('ProjectID',id.parse(req.params.projectId)),param.int('ScreenGroupID',id.parse(req.params.groupId))],dbContext(req)); res.status(204).end();
}));
router.put('/screens/:screenId',managerOnly,projectAccess('manage'),wrap(async(req,res)=>{
 const b=assignmentBody.parse(req.body); const row=await executeProcedureSingle('MobileCode_ScreenGroup_Assignsp',[param.int('ProjectID',id.parse(req.params.projectId)),param.int('ScreenID',id.parse(req.params.screenId)),param.int('ScreenGroupID',b.screenGroupId)],dbContext(req)); res.json({screenId:row.ScreenID,screenGroupId:row.ScreenGroupID});
}));
module.exports=router;
