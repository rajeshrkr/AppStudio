'use strict';
const express=require('express');
const {z}=require('zod');
const {authenticate,requireRole}=require('../../shared/security/authenticate');
const {checkProject}=require('../../shared/security/projectAccess');
const {executeProcedure,param}=require('../../shared/db/procedureClient');
const {dbContext}=require('../../shared/utils/requestContext');
const {AppError}=require('../../shared/errors/AppError');
const router=express.Router();
router.use(authenticate,requireRole('Project Manager','Developer'));
const id=v=>Number.isSafeInteger(Number(v))&&Number(v)>0;
const body=z.object({endpointName:z.string().trim().min(2).max(100).regex(/^[\w -]+$/),baseUrl:z.string().url().max(500),method:z.enum(['GET','POST','PUT','PATCH','DELETE']),path:z.string().min(1).max(500),timeoutSeconds:z.number().int().min(1).max(60).default(30)}).strict();
function validateUrl(base,path){
 const u=new URL(base);
 if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.port&&u.port!=='443')throw AppError.badRequest('Only HTTPS base URLs without credentials, query, fragment or custom ports are allowed.');
 const host=u.hostname.toLowerCase();
 if(host==='localhost'||host.endsWith('.localhost')||host.endsWith('.local')||host.endsWith('.internal')||host.endsWith('.test')||host.endsWith('.invalid')||host.endsWith('.example')||host==='metadata.google.internal'||/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)||host.includes(':')||!host.includes('.'))throw AppError.badRequest('API hostname must be a public DNS hostname.');
 if(!path.startsWith('/')||path.startsWith('//')||/[?#\\]/.test(path)||/\.\./.test(path))throw AppError.badRequest('Invalid relative API path.');
}
router.get('/:projectId/endpoints',async(req,res)=>{
 if(!id(req.params.projectId))throw AppError.badRequest('Invalid project ID');
 await checkProject(req,req.params.projectId);
 const r=await executeProcedure('MobileCode_ProjectApiEndpoint_List_sp',[param.int('ProjectID',Number(req.params.projectId))],dbContext(req));
 res.json({items:(r.recordsets[0]||[]).filter(x=>x.IsActive===true||x.IsActive===1)});
});
router.post('/:projectId/endpoints',requireRole('Project Manager'),async(req,res)=>{
 if(!id(req.params.projectId))throw AppError.badRequest('Invalid project ID');
 await checkProject(req,req.params.projectId,'manage');
 const parsed=body.safeParse(req.body);
 if(!parsed.success)throw AppError.badRequest('Invalid API endpoint fields.',parsed.error.issues);
 const b=parsed.data;validateUrl(b.baseUrl,b.path);
 const r=await executeProcedure('MobileCode_ProjectApiEndpoint_Save_sp',[param.int('ProjectID',Number(req.params.projectId)),param.nvarchar('EndpointName',b.endpointName,100),param.nvarchar('BaseUrl',b.baseUrl,500),param.nvarchar('HttpMethod',b.method,6),param.nvarchar('RelativePath',b.path,500),param.int('TimeoutSeconds',b.timeoutSeconds),param.int('ChangedBy',req.user.userId)],dbContext(req));
 res.status(201).json({item:r.recordsets[0]?.[0]||null});
});
router.delete('/:projectId/endpoints/:endpointId',requireRole('Project Manager'),async(req,res)=>{
 if(!id(req.params.projectId)||!id(req.params.endpointId))throw AppError.badRequest('Invalid ID');
 await checkProject(req,req.params.projectId,'manage');
 await executeProcedure('MobileCode_ProjectApiEndpoint_Remove_sp',[param.int('ProjectID',Number(req.params.projectId)),param.int('EndpointID',Number(req.params.endpointId))],dbContext(req));
 res.status(204).end();
});
// PM-only credentials: never echoed in responses, logs or Studio screen definitions.
router.put('/:projectId/endpoints/:endpointId/credential',requireRole('Project Manager'),async(req,res)=>{
 if(!id(req.params.projectId)||!id(req.params.endpointId))throw AppError.badRequest('Invalid ID');
 await checkProject(req,req.params.projectId,'manage');
 const schema=z.discriminatedUnion('authType',[
  z.object({authType:z.literal('Bearer'),secret:z.string().min(1).max(4096)}).strict(),
  z.object({authType:z.literal('ApiKey'),headerName:z.string().regex(/^[A-Za-z][A-Za-z0-9-]{0,63}$/),secret:z.string().min(1).max(4096)}).strict(),
  z.object({authType:z.literal('Basic'),username:z.string().min(1).max(256),secret:z.string().min(1).max(4096)}).strict()
 ]);
 const parsed=schema.safeParse(req.body);if(!parsed.success)throw AppError.badRequest('Invalid API credential fields.');
 if(parsed.data.authType==='ApiKey'&&['host','content-length','connection','transfer-encoding','authorization','cookie','accept'].includes(parsed.data.headerName.toLowerCase()))throw AppError.badRequest('Reserved API header name.');
 await require('./apiCredentialService').save(req,Number(req.params.projectId),Number(req.params.endpointId),parsed.data);
 res.status(204).end();
});
router.delete('/:projectId/endpoints/:endpointId/credential',requireRole('Project Manager'),async(req,res)=>{
 if(!id(req.params.projectId)||!id(req.params.endpointId))throw AppError.badRequest('Invalid ID');
 await checkProject(req,req.params.projectId,'manage');
 await require('./apiCredentialService').remove(req,Number(req.params.projectId),Number(req.params.endpointId));res.status(204).end();
});
// Execution accepts only a registered endpoint ID, never a client URL, host or method.
router.post('/:projectId/endpoints/:endpointId/execute',async(req,res)=>{
 if(!id(req.params.projectId)||!id(req.params.endpointId))throw AppError.badRequest('Invalid ID');
 await checkProject(req,req.params.projectId);
 const schema=z.object({query:z.record(z.string(),z.union([z.string(),z.number(),z.boolean()])).optional(),body:z.unknown().optional()}).strict();
 const parsed=schema.safeParse(req.body);
 if(!parsed.success)throw AppError.badRequest('Invalid API execution inputs.');
 const {executeApprovedEndpoint}=require('./apiExecutionService');
 const output=await executeApprovedEndpoint(req,Number(req.params.projectId),Number(req.params.endpointId),parsed.data);
 res.json(output);
});
module.exports=router;
