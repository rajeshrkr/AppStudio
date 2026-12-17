'use strict';
const express = require('express');
const { executeProcedure, param } = require('../../shared/db/procedureClient');
const { dbContext } = require('../../shared/utils/requestContext');
const { checkProject } = require('../../shared/security/projectAccess');
const { getAIConfig } = require('../aiSettings/aiConfigStore');
const crypto = require('crypto');
const router = express.Router();
const ALIASES = {TextInput:'TextBox',Label:'DisplayField'};
// Stored procedure only (MobileCode_AIConfig_Get_sp).
const settings=(req)=>getAIConfig(dbContext(req));
function decrypt(value){const secret=process.env.AI_CONFIG_ENCRYPTION_KEY||'';if(!/^[0-9a-f]{64}$/i.test(secret))throw Error('AI encryption secret not configured');const b=Buffer.from(value,'base64');const d=crypto.createDecipheriv('aes-256-gcm',Buffer.from(secret,'hex'),b.subarray(0,12));d.setAuthTag(b.subarray(12,28));return Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8');}
router.post('/projects/:projectId/generate',async(req,res,next)=>{try{
 const projectId=Number(req.params.projectId);if(!Number.isSafeInteger(projectId)||projectId<=0)return res.status(400).json({message:'Invalid project'});
 await checkProject(req,projectId,'read');
 const {prompt,mockOnly=true}=req.body||{};if(typeof prompt!=='string'||!prompt.trim()||prompt.length>6000||typeof mockOnly!=='boolean')return res.status(400).json({message:'Prompt must be 1-6000 characters.'});
 const cfg=await settings(req);if(!cfg?.Enabled||!cfg?.ProjectManagerAIEnabled)return res.status(403).json({message:'AI generation is disabled by Admin. Use Visual Designer.'});if(!cfg.EncryptedApiKey)return res.status(409).json({message:'AI App Designer is not enabled or configured by Admin.'});
 if(cfg.Provider!=='openai')return res.status(400).json({message:'Unsupported AI provider.'});
 const assignment=await executeProcedure('MobileCode_ProjectComponentRelease_Get_sp',[param.int('ProjectID',projectId)],dbContext(req));const release=assignment.recordsets[0]?.[0];if(!release?.ReleaseID)return res.status(409).json({message:'Project has no assigned published component release.'});
 const result=await executeProcedure('MobileCode_ComponentRelease_Items_sp',[param.int('ReleaseID',release.ReleaseID)],dbContext(req));
 const allowed=new Map();for(const x of result.recordsets[0]||[]){if(x.PublishStatus!=='Published'||x.SourceType==='ThirdParty')continue;const type=ALIASES[x.AdapterKey]||x.AdapterKey;if(!allowed.has(type))allowed.set(type,{type,masterComponentId:Number(x.ComponentID),label:x.DisplayName||type});}
 if(!allowed.size)return res.status(409).json({message:'No approved components in project release.'});
 const catalog=[...allowed.values()];const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),Math.min(Math.max(cfg.TimeoutMs||60000,5000),120000));
 let response;try{response=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:`Bearer ${decrypt(cfg.EncryptedApiKey)}`,'Content-Type':'application/json'},body:JSON.stringify({model:cfg.ModelName,max_output_tokens:5000,input:[{role:'system',content:'You are a RNLCS V9 screen design planner. Generate exactly ONE mobile screen. Output ONLY valid JSON with {screens:[{name:string,components:[{type:string,props:object}]}],limitations:[string]}. Choose component types EXCLUSIVELY from the provided approved catalog. No JSX, HTML, custom components, event types, actions, executable code, SQL, APIs or external libraries. Never invent events. Exactly 1 screen and at most 40 components. Do not generate an application or other screens.'},{role:'user',content:JSON.stringify({requirement:prompt,mockOnly,approvedComponents:catalog.map(x=>x.type)})}]}),signal:controller.signal});}finally{clearTimeout(timeout);}
 if(!response.ok)return res.status(502).json({message:`AI generation failed (HTTP ${response.status}).`});
 const raw=await response.json();const content=(raw.output||[]).flatMap(x=>x.content||[]).filter(x=>x.type==='output_text').map(x=>x.text).join('');let draft;try{draft=JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g,''));}catch{return res.status(502).json({message:'AI returned invalid design JSON.'});}
 if(!Array.isArray(draft.screens)||draft.screens.length!==1)return res.status(422).json({message:'AI returned an invalid screen structure.'});
 const limitations=Array.isArray(draft.limitations)?draft.limitations.filter(x=>typeof x==='string').slice(0,30):[];
 const screens=draft.screens.map((s,si)=>{const name=typeof s.name==='string'?s.name.slice(0,100):`Screen ${si+1}`;const components=[];for(const c of (Array.isArray(s.components)?s.components:[]).slice(0,40)){const a=allowed.get(c.type);if(!a){limitations.push(`${name}: unsupported component omitted (${String(c.type).slice(0,60)}).`);continue;}components.push({type:a.type,label:a.label,masterComponentId:a.masterComponentId,props:c.props&&typeof c.props==='object'&&!Array.isArray(c.props)?c.props:{}});}return {name,components,events:[],mockData:[]};});
 res.json({screens,limitations,libraryReleaseId:Number(release.ReleaseID),libraryVersion:release.VersionLabel||'',status:'review-only',executable:false,provider:cfg.Provider});
 }catch(e){if(e.name==='AbortError')return res.status(504).json({message:'AI generation timed out.'});next(e);}});
module.exports=router;
