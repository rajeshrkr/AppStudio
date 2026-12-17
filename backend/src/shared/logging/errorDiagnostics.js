'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(process.env.RNLCS_LOG_DIR || path.join(__dirname, '../../../../logs'));
const MAX_BYTES = Math.max(1024 * 1024, Number(process.env.RNLCS_LOG_MAX_MB || 50) * 1024 * 1024);
const safeToken = (value, max=80) => String(value ?? '').replace(/[^a-zA-Z0-9_.-]/g, '').slice(0,max);
/** Technical block as stored in logs and the monitor: known keys only, short text, secrets masked. */
const TECH_KEYS=['source','procedure','table','column','constraint','index','parameter','database','duplicateValue','sqlNumber','sqlState','sqlSeverity','sqlLine','driverCode','exceptionType','environment','host','httpStatus','operation','originalMessage'];
function cleanTechnical(t){
  if(!t||typeof t!=='object')return null;
  const {redact}=require('../errors/errorDetails');
  const out={};
  for(const k of TECH_KEYS){const v=t[k];if(v==null||v==='')continue;out[k]=typeof v==='number'?v:redact(v,k==='originalMessage'?1000:200);}
  return Object.keys(out).length?out:null;
}
function appendError({err,correlationId,method,path:requestPath,statusCode,code,technical}) {
  try {
    const dir=path.join(ROOT,'StudioErrors');
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    const day=new Date().toISOString().slice(0,10);
    let file=path.join(dir,`${day}.log`);
    for(let i=1;i<1000 && fs.existsSync(file) && fs.statSync(file).size>=MAX_BYTES;i++)file=path.join(dir,`${day}-${i}.log`);
    // Technical block only (procedure, object names, SQL number, redacted message): no stack traces, query text, parameters or credentials.
    const entry={timestamp:new Date().toISOString(),kind:'studio-error',correlationId:safeToken(correlationId,64),
      method:safeToken(method,12),path:String(requestPath||'').split('?')[0].replace(/[^a-zA-Z0-9_./:-]/g,'').slice(0,220),
      statusCode:Number(statusCode)||500,errorCode:safeToken(code),exceptionType:safeToken(err?.name),
      driverCode:safeToken(err?.code),sqlNumber:Number.isInteger(err?.number)?err.number:null,
      originalCode:safeToken(err?.originalError?.code),originalSqlNumber:Number.isInteger(err?.originalError?.number)?err.originalError.number:null,
      technical:cleanTechnical(technical)};
    fs.appendFileSync(file,JSON.stringify(entry)+'\n',{encoding:'utf8',mode:0o600});
  }catch(_){/* diagnostics must not affect requests */}
}
module.exports={appendError,cleanTechnical};
