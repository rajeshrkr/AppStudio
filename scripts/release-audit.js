#!/usr/bin/env node
'use strict';
// Read-only release gate: does not connect to SQL Server or modify source files.
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const root = path.resolve(__dirname, '..');
const results = [];
const add = (name, ok, detail, blocking=true) => results.push({name, status:ok?'PASS':'FAIL', blocking, detail});
const file = (rel) => fs.existsSync(path.join(root,rel));
for (const rel of ['studio/package.json','backend/package.json','generator/package.json','generator/src/catalog/componentCatalog.json','backend/src/app.js','backend/src/server.js','database/deploy_database.bat']) add('Required file: '+rel,file(rel),file(rel)?'Present':'Missing');
try { const c=JSON.parse(fs.readFileSync(path.join(root,'generator/src/catalog/componentCatalog.json'),'utf8'));add('Component catalog parses',!!c,'JSON valid'); } catch(e) {add('Component catalog parses',false,e.message)}
const checkTree=(base)=>{let count=0; const failures=[];const walk=(dir)=>{for(const e of fs.readdirSync(dir,{withFileTypes:true})){if(['node_modules','dist','.git'].includes(e.name))continue;const f=path.join(dir,e.name);if(e.isDirectory())walk(f);else if(e.name.endsWith('.js')&&!e.name.endsWith('.config.js')){count++;const r=cp.spawnSync(process.execPath,['--check',f],{encoding:'utf8'});if(r.status!==0)failures.push(path.relative(root,f)+': '+(r.stderr||'syntax failure').slice(0,180));}}};walk(path.join(root,base));add('Node JS syntax: '+base,failures.length===0,`${count} files checked; ${failures.length} failures${failures.length?'; '+failures.slice(0,3).join(' | '):''}`)};
checkTree('backend/src');checkTree('generator/src');
for(const area of ['studio','backend','generator']){
 const nm=file(`${area}/node_modules`);
 add(`${area} dependencies installed`,nm,nm?'node_modules present':'Install dependencies and run actual build/tests',false);
}
const requiredEnv=['NODE_ENV','JWT_SECRET','DB_SERVER','DB_NAME','DB_USER','DB_PASSWORD','CORS_ORIGINS'];
const missing=requiredEnv.filter(k=>!process.env[k]);
add('Deployment environment variables',missing.length===0,missing.length?'Missing: '+missing.join(', '):'All required variables provided',false);
const prod=process.env.NODE_ENV==='production';
add('Production runtime selected',prod,prod?'NODE_ENV=production':'Set NODE_ENV=production for production validation',false);
add('JWT secret strength',!!process.env.JWT_SECRET&&process.env.JWT_SECRET.length>=32,'JWT_SECRET must be at least 32 characters',false);
add('TLS SQL Server certificate validation',process.env.DB_TRUST_SERVER_CERTIFICATE==='false','Set DB_TRUST_SERVER_CERTIFICATE=false for production',false);
add('Release acceptance evidence',file('release-evidence/APPROVAL.json'),'Release evidence must be supplied and verified separately',false);
const blocking=results.filter(r=>r.blocking&&r.status==='FAIL').length;
const warnings=results.filter(r=>!r.blocking&&r.status==='FAIL').length;
const report={generatedAt:new Date().toISOString(),source:'RNLCS V9 Increment 22',status:blocking?'SOURCE_GATE_FAIL':'SOURCE_GATE_PASS_NOT_PRODUCTION_APPROVED',blockingFailures:blocking,unverifiedGates:warnings,results};
const output=path.join(root,'release-evidence','source-audit.json');fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({status:report.status,blockingFailures:blocking,unverifiedGates:warnings,report:output},null,2));
process.exitCode=blocking?1:0;
