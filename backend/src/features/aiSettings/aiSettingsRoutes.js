 'use strict';
const express = require('express');
const crypto = require('crypto');
const { dbContext } = require('../../shared/utils/requestContext');
const { getAIConfig, saveAIConfig } = require('./aiConfigStore');
const router = express.Router();
const allowed = new Set(['openai']);
function secretKey() {
  const raw = process.env.AI_CONFIG_ENCRYPTION_KEY || '';
  if (!/^[a-f0-9]{64}$/i.test(raw)) throw new Error('AI_CONFIG_ENCRYPTION_KEY must be 64 hex characters.');
  return Buffer.from(raw,'hex');
}
function encrypt(value) {
  const iv=crypto.randomBytes(12), cipher=crypto.createCipheriv('aes-256-gcm',secretKey(),iv);
  const data=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64');
}
function decrypt(value) {
  const buf=Buffer.from(value,'base64');
  const decipher=crypto.createDecipheriv('aes-256-gcm',secretKey(),buf.subarray(0,12));
  decipher.setAuthTag(buf.subarray(12,28));
  return Buffer.concat([decipher.update(buf.subarray(28)),decipher.final()]).toString('utf8');
}
// Stored procedures only (MobileCode_AIConfig_Get_sp / _Save_sp).
const getRow=(req)=>getAIConfig(dbContext(req));
function publicRow(row){return {enabled:!!row?.Enabled,projectManagerAIEnabled:!!row?.ProjectManagerAIEnabled,provider:row?.Provider||'openai',model:row?.ModelName||'',timeoutMs:row?.TimeoutMs||60000,hasKey:!!row?.EncryptedApiKey,updatedAt:row?.UpdatedAt||null};}
router.get('/access',async(req,res,next)=>{try{const row=await getRow(req);res.json({enabled:!!row?.Enabled,projectManagerAIEnabled:!!row?.ProjectManagerAIEnabled});}catch(e){next(e);}});
router.get('/',async(req,res,next)=>{try{res.json(publicRow(await getRow(req)));}catch(e){next(e);}});
router.put('/',async(req,res,next)=>{try{
 const b=req.body||{};
 if(typeof b.projectManagerAIEnabled!=='boolean')return res.status(400).json({message:'Invalid Project Manager AI permission.'});
 if(typeof b.enabled!=='boolean'||!allowed.has(b.provider)||typeof b.model!=='string'||!/^[a-zA-Z0-9._:-]{1,100}$/.test(b.model)||!Number.isInteger(b.timeoutMs)||b.timeoutMs<5000||b.timeoutMs>120000) return res.status(400).json({message:'Invalid AI configuration.'});
 if(b.apiKey!==undefined&&(typeof b.apiKey!=='string'||b.apiKey.length>400||b.apiKey.length<10)) return res.status(400).json({message:'Invalid API key.'});
 const current=await getRow(req);const newKey=b.apiKey?encrypt(b.apiKey):null;const key=newKey||current?.EncryptedApiKey||null;
 if(b.enabled&&!key) return res.status(400).json({message:'Provide an API key before enabling AI.'});
 // A new key replaces the saved one; without one the saved key is kept (NULL in the procedure).
 const saved=await saveAIConfig({enabled:b.enabled,projectManagerAIEnabled:b.projectManagerAIEnabled,provider:b.provider,model:b.model,timeoutMs:b.timeoutMs,encryptedApiKey:newKey},dbContext(req));
 res.json(publicRow(saved));
}catch(e){next(e);}});
router.post('/test',async(req,res,next)=>{try{
 const row=await getRow(req);if(!row?.EncryptedApiKey)return res.status(400).json({message:'Save an API key first.'});
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),Math.min(row.TimeoutMs||60000,30000));
 try {const response=await fetch('https://api.openai.com/v1/models',{headers:{Authorization:`Bearer ${decrypt(row.EncryptedApiKey)}`},signal:controller.signal});
 if(!response.ok)return res.status(502).json({message:`AI provider connection failed (HTTP ${response.status}).`});
 res.json({ok:true,message:'OpenAI authentication successful. Model access and generation not yet verified.'});
 }finally{clearTimeout(timer);}
}catch(e){if(e.name==='AbortError')return res.status(504).json({message:'AI provider timed out.'});next(e);}});
module.exports=router;
