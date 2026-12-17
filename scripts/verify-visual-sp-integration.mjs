import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
const root=resolve(import.meta.dirname,'..');
const read=p=>readFileSync(resolve(root,p),'utf8');
const checks=[
 ['Page exists',existsSync(resolve(root,'studio/src/features/visualSp/VisualSpBuilderPage.jsx'))],
 ['SQL generator exists',existsSync(resolve(root,'studio/src/features/visualSp/sqlGenerator.js'))],
 ['Page route registered',read('studio/src/App.jsx').includes('path="development-tools/visual-sp-builder"')],
 ['Role guard present',read('studio/src/App.jsx').includes("role==='Admin'||role==='Project Manager'||role==='Developer'")],
 ['Navigation entry present',read('studio/src/shared/components/layout/navigation.js').includes('/development-tools/visual-sp-builder')],
 ['Script export present',read('studio/src/features/visualSp/VisualSpBuilderPage.jsx').includes('.sql')],
 ['No SQL execution endpoint in builder page',!(/fetch\(|axios\.|executeProcedure|deployProcedure/i.test(read('studio/src/features/visualSp/VisualSpBuilderPage.jsx')))],
 ['Regression tests available',existsSync(resolve(root,'studio/src/features/visualSp/sqlGenerator.node.test.js'))]
];
for(const [name,pass] of checks) console.log(`${pass?'PASS':'FAIL'} ${name}`);
if(checks.some(([,pass])=>!pass)) process.exitCode=1;
