'use strict';
const express = require('express');
const crypto = require('crypto');
const { executeProcedure, param } = require('../../shared/db/procedureClient');
const { dbContext } = require('../../shared/utils/requestContext');
const { getAIConfig } = require('../aiSettings/aiConfigStore');
const { checkProject } = require('../../shared/security/projectAccess');
const router = express.Router();
const { generateMockSql } = require('./mockSqlExport');
const aliases = { TextInput:'TextBox', Label:'DisplayField' };
function decrypt(value) { const secret=process.env.AI_CONFIG_ENCRYPTION_KEY||''; if(!/^[0-9a-f]{64}$/i.test(secret)) throw Error('AI encryption secret not configured'); const b=Buffer.from(value,'base64'); const d=crypto.createDecipheriv('aes-256-gcm',Buffer.from(secret,'hex'),b.subarray(0,12)); d.setAuthTag(b.subarray(12,28)); return Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8'); }
// Safe draft only: never read business SQL, execute business procedures, or persist AI output.
router.post('/projects/:projectId/blueprint',async(req,res,next)=>{try {
 const projectId=Number(req.params.projectId); if(!Number.isSafeInteger(projectId)||projectId<=0)return res.status(400).json({message:'Invalid project'});
 await checkProject(req,projectId,'read');
 const prompt=req.body?.prompt; if(typeof prompt!=='string'||prompt.trim().length<10||prompt.length>6000)return res.status(400).json({message:'Prompt must be 10-6000 characters.'});
 const cfg=await getAIConfig(dbContext(req)); if(!cfg?.Enabled||!cfg?.ProjectManagerAIEnabled)return res.status(403).json({message:'AI Project Builder is disabled by Admin. Use Visual Designer.'}); if(!cfg.EncryptedApiKey)return res.status(409).json({message:'Admin must configure AI first.'});
 if(cfg.Provider!=='openai')return res.status(409).json({message:'This adapter currently supports OpenAI only; other provider adapters are pending.'});
 const assignment=await executeProcedure('MobileCode_ProjectComponentRelease_Get_sp',[param.int('ProjectID',projectId)],dbContext(req)); const release=assignment.recordsets[0]?.[0]; if(!release?.ReleaseID)return res.status(409).json({message:'Assign a published component library release first.'});
 const result=await executeProcedure('MobileCode_ComponentRelease_Items_sp',[param.int('ReleaseID',release.ReleaseID)],dbContext(req));
 const allowed=new Map(); for(const c of result.recordsets[0]||[]){if(c.PublishStatus!=='Published'||c.SourceType==='ThirdParty')continue;const type=aliases[c.AdapterKey]||c.AdapterKey;if(!allowed.has(type))allowed.set(type,{type,masterComponentId:Number(c.ComponentID),label:c.DisplayName||type});}
 if(!allowed.size)return res.status(409).json({message:'No approved components.'});
 const abort=new AbortController(); const timer=setTimeout(()=>abort.abort(),Math.min(Math.max(Number(cfg.TimeoutMs)||60000,5000),120000));let response;
 try{response=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:`Bearer ${decrypt(cfg.EncryptedApiKey)}`,'Content-Type':'application/json'},signal:abort.signal,body:JSON.stringify({model:cfg.ModelName,max_output_tokens:11000,input:[{role:'system',content:'Create a multi-screen RNLCS mobile app PROJECT BLUEPRINT as JSON only. Schema: {projectName:string,theme:{primaryColor:string,fontFamily:string},roles:string[],screens:[{name:string,role:string,components:[{type:string,props:object}],mockData:[{key:string,rows:object[]}],navigation:[{label:string,targetScreen:string}]}],limitations:string[]}. Between 2 and 12 screens, maximum 30 components per screen, maximum 20 mock records per dataset, maximum 4 datasets per screen. Component type MUST be from approved list. Include realistic FICTIONAL mock data only. No SQL, API calls, scripts, executable code, live data, external integrations, actions or credentials. Navigation is a non-executable proposed link. Use generic fonts and hex colors. Return valid JSON only.'},{role:'user',content:JSON.stringify({prompt,approvedComponents:[...allowed.keys()]})}]})});}finally{clearTimeout(timer);}
 if(!response.ok)return res.status(502).json({message:`AI provider returned HTTP ${response.status}`});const payload=await response.json();const output=(payload.output||[]).flatMap(x=>x.content||[]).filter(x=>x.type==='output_text').map(x=>x.text).join('');let draft;
 try{draft=JSON.parse(output.replace(/^```(?:json)?\s*|\s*```$/g,''));}catch{return res.status(502).json({message:'AI response was not valid JSON.'});}
 if(!Array.isArray(draft.screens)||draft.screens.length<2||draft.screens.length>12)return res.status(422).json({message:'Expected 2-12 screens.'});
 const limitations=Array.isArray(draft.limitations)?draft.limitations.filter(x=>typeof x==='string').slice(0,20):[];
 const names=new Set(draft.screens.map(s=>String(s.name||'').slice(0,90)));
 const screens=draft.screens.map((s,i)=>{const name=String(s.name||`Screen ${i+1}`).slice(0,90);const components=[];for(const c of (Array.isArray(s.components)?s.components:[]).slice(0,30)){const a=allowed.get(c.type);if(!a){limitations.push(`${name}: unsupported component ${String(c.type).slice(0,40)} omitted`);continue;}components.push({type:a.type,label:a.label,masterComponentId:a.masterComponentId,props:c.props&&typeof c.props==='object'&&!Array.isArray(c.props)?c.props:{}});}
 const mockData=(Array.isArray(s.mockData)?s.mockData:[]).slice(0,4).map((d,j)=>({key:String(d.key||`dataset${j+1}`).slice(0,50),rows:(Array.isArray(d.rows)?d.rows:[]).slice(0,20).filter(r=>r&&typeof r==='object'&&!Array.isArray(r)).map(r=>Object.fromEntries(Object.entries(r).slice(0,20).filter(([k,v])=>typeof k==='string'&&['string','number','boolean'].includes(typeof v)).map(([k,v])=>[k.slice(0,60),typeof v==='string'?v.slice(0,500):v])))}));
 const navigation=(Array.isArray(s.navigation)?s.navigation:[]).slice(0,12).filter(n=>names.has(n.targetScreen)).map(n=>({label:String(n.label||'Open').slice(0,80),targetScreen:n.targetScreen}));return {name,role:String(s.role||'User').slice(0,60),components,mockData,navigation,events:[]};});
 res.json({format:'RNLCS_AI_PROJECT_BLUEPRINT',version:1,projectName:String(draft.projectName||'AI Demo Project').slice(0,100),theme:{primaryColor:/^#[0-9a-f]{6}$/i.test(draft.theme?.primaryColor)?draft.theme.primaryColor:'#0F766E',fontFamily:String(draft.theme?.fontFamily||'System').slice(0,60)},roles:(Array.isArray(draft.roles)?draft.roles:[]).slice(0,10).map(x=>String(x).slice(0,60)),screens,limitations,libraryReleaseId:Number(release.ReleaseID),status:'review-only',executable:false,mockOnly:true,sourceDatabaseAccess:false});
 }catch(e){if(e.name==='AbortError')return res.status(504).json({message:'AI request timed out'});next(e);}});
router.post('/projects/:projectId/export-mock-sql', async (req,res,next) => { try {
 const projectId=Number(req.params.projectId);
 if(!Number.isSafeInteger(projectId)||projectId<=0)return res.status(400).json({message:'Invalid project'});
 await checkProject(req,projectId,'read');
 const cfg=await getAIConfig(dbContext(req));
 if(!cfg?.Enabled||!cfg?.ProjectManagerAIEnabled)return res.status(403).json({message:'AI Project Builder disabled by Admin.'});
 if(req.body?.accepted !== true)return res.status(409).json({message:'Project Manager global acceptance is required.'});
 const release=await executeProcedure('MobileCode_ProjectComponentRelease_Get_sp',[param.int('ProjectID',projectId)],dbContext(req));
 const assigned=Number(release.recordsets[0]?.[0]?.ReleaseID);
 if(!assigned || assigned !== Number(req.body?.blueprint?.libraryReleaseId))return res.status(409).json({message:'Blueprint component release is no longer assigned to this project.'});
 const result=generateMockSql(req.body.blueprint);
 res.json(result);
 }catch(e){if(e.status)return res.status(e.status).json({message:e.message});next(e);}
});
module.exports=router;
