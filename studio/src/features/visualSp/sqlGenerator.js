/** Deterministic script-only generator. Never sends SQL to a server. */
const identifier = /^[A-Za-z][A-Za-z0-9_]*$/;
const types = /^(INT|BIGINT|BIT|DATE|DATETIME|DATETIME2|DECIMAL\(\d{1,2},\s*\d{1,2}\)|NVARCHAR\((?:MAX|\d{1,4})\)|VARCHAR\((?:MAX|\d{1,4})\)|UNIQUEIDENTIFIER)$/i;
const unsafe = /(;|--|\/\*|\*\/|\b(EXEC(?:UTE)?|DROP|ALTER|CREATE|TRUNCATE|OPENROWSET|OPENQUERY|XP_CMDSHELL)\b)/i;
const allowedExpression = /^[\w\s@.()=<>!+*\/%,'-]+$/;
const forbiddenExpression = /\b(UNION|WAITFOR|SHUTDOWN|GRANT|REVOKE|DENY|MERGE|BULK|BACKUP|RESTORE|INTO|OUTPUT)\b/i;
export const BLOCK_TYPES = ['SELECT','INSERT','UPDATE','DELETE','DECLARE','SET','IF','ELSE','END IF','WHILE','END WHILE','RETURN DATASET'];
export const initialModel = { name:'ProductionSummary', purpose:'Production summary for a project', author:'Developer', parameters:[{name:'ProjectID',type:'INT'}], blocks:[{id:1,type:'SELECT',table:'Production_Details',columns:'ProductionDate, ProductionQty',where:'ProjectID = @ProjectID'}] };
const id = (value,label,errors) => {if(!identifier.test(String(value||''))) errors.push(`${label} must contain letters, digits and underscores and start with a letter.`); return String(value||'');};
const expr = (value,label,errors) => { const s=String(value||'').trim(); if(!s || unsafe.test(s) || forbiddenExpression.test(s) || !allowedExpression.test(s)) errors.push(`${label} is empty or contains unsupported SQL syntax.`); return s; };
const columns = (v,errors) => {const names=String(v||'').split(',').map(x=>x.trim()); names.forEach(x=>id(x,'Column',errors)); return names.join(', ');};
const optionalColumns = (value,label,errors) => {
 const raw=String(value||'').trim();
 if(!raw)return '';
 const parts=raw.split(',').map(v=>v.trim());
 parts.forEach(v=>id(v,label,errors));
 return parts.join(', ');
};
const selectSql = (b,at,errors) => {
 const table=id(b.table,`${at} table`,errors);
 const selected=columns(b.columns,errors);
 const aggregate=String(b.aggregate||'').trim().toUpperCase();
 let projection=selected;
 if(aggregate){
  if(!['SUM','COUNT','AVG','MIN','MAX'].includes(aggregate))errors.push(`${at}: unsupported aggregate.`);
  const aggCol=id(b.aggregateColumn,`${at} aggregate column`,errors);
  const alias=id(b.aggregateAlias,`${at} aggregate alias`,errors);
  projection+=`, ${aggregate}(${aggCol}) AS ${alias}`;
 }
 let sql=`SELECT ${projection} FROM ${table}`;
 if(b.joinTable?.trim()){
  const joinType=String(b.joinType||'INNER').toUpperCase();
  if(!['INNER','LEFT','RIGHT'].includes(joinType))errors.push(`${at}: invalid JOIN type.`);
  const joined=id(b.joinTable,`${at} joined table`,errors);
  const left=id(b.joinLeft,`${at} left join column`,errors);
  const right=id(b.joinRight,`${at} right join column`,errors);
  sql+=` ${joinType} JOIN ${joined} ON ${table}.${left} = ${joined}.${right}`;
 }
 if(b.where?.trim())sql+=` WHERE ${expr(b.where,`${at} WHERE`,errors)}`;
 const group=optionalColumns(b.groupBy,`${at} GROUP BY column`,errors);
 if(group)sql+=` GROUP BY ${group}`;
 const order=optionalColumns(b.orderBy,`${at} ORDER BY column`,errors);
 if(order){
  const dir=String(b.orderDirection||'ASC').toUpperCase();
  if(!['ASC','DESC'].includes(dir))errors.push(`${at}: invalid ORDER BY direction.`);
  sql+=` ORDER BY ${order} ${dir}`;
 }
 return sql+';';
};
export function generateSql(model) {
 const errors=[]; const name=id(model.name,'Procedure name',errors);
 if(/^MobileCode_/i.test(name)||/_sp$/i.test(name))errors.push('Enter only the procedure name; MobileCode_ prefix and _sp suffix are added automatically.');
 const params=(model.parameters||[]).map(p=>{const n=id(p.name,'Parameter',errors);if(!types.test(p.type||''))errors.push(`Unsupported type for @${n}`);return `    @${n} ${p.type}`;});
 if(new Set((model.parameters||[]).map(p=>String(p.name||'').toLowerCase())).size!==params.length)errors.push('Duplicate parameter names.');
 const known=new Set((model.parameters||[]).map(p=>String(p.name||'').toLowerCase())); const body=[]; const stack=[];
 if(!(model.blocks||[]).length)errors.push('At least one logic block is required.');
 if((model.blocks||[]).some(b=>!b||!BLOCK_TYPES.includes(b.type)))errors.push('Unsupported or malformed logic block.');
 if((model.blocks||[]).length>200)errors.push('Maximum 200 logic blocks.');
 if(params.length>100)errors.push('Maximum 100 parameters.');
 const emit=(s,depth=stack.length)=>body.push(`${'    '.repeat(Math.max(0,depth)+2)}${s}`);
 (model.blocks||[]).forEach((b,index)=>{
  const at=`Block ${index+1} (${b.type})`; const table=()=>id(b.table,`${at} table`,errors);
  const condition=()=>expr(b.condition,`${at} condition`,errors);
  switch(b.type){
   case 'SELECT': emit(selectSql(b,at,errors));break;
   case 'RETURN DATASET': emit(selectSql(b,at,errors));break;
   case 'INSERT': {const cs=columns(b.columns,errors);const vals=String(b.values||'').split(',').map(x=>expr(x,`${at} value`,errors)).join(', ');if(cs.split(',').length!==vals.split(',').length)errors.push(`${at}: columns and values must match.`);emit(`INSERT INTO ${table()} (${cs}) VALUES (${vals});`);break;}
   case 'UPDATE': emit(`UPDATE ${table()} SET ${expr(b.set,`${at} SET`,errors)} WHERE ${expr(b.where,`${at} WHERE`,errors)};`);break;
   case 'DELETE': emit(`DELETE FROM ${table()} WHERE ${expr(b.where,`${at} WHERE`,errors)};`);break;
   case 'DECLARE': {const n=id(b.variable,`${at} variable`,errors);if(!types.test(b.dataType||''))errors.push(`${at}: invalid variable type`);if(known.has(n.toLowerCase()))errors.push(`${at}: duplicate variable`);known.add(n.toLowerCase());emit(`DECLARE @${n} ${b.dataType};`);break;}
   case 'SET': {const variable=id(b.variable,`${at} variable`,errors);if(!known.has(variable.toLowerCase()))errors.push(`${at}: @${variable} must be declared before SET.`);emit(`SET @${variable} = ${expr(b.value,`${at} value`,errors)};`);break;}
   case 'IF': emit(`IF ${condition()}`);emit('BEGIN');stack.push('IF');break;
   case 'ELSE': if(stack.at(-1)!=='IF')errors.push(`${at}: ELSE requires an open IF without an existing ELSE.`);else {emit('END',stack.length-1);emit('ELSE',stack.length-1);emit('BEGIN',stack.length-1);stack[stack.length-1]='ELSE';}break;
   case 'END IF': if(!['IF','ELSE'].includes(stack.at(-1)))errors.push(`${at}: no matching IF.`);else {stack.pop();emit('END',stack.length);}break;
   case 'WHILE': emit(`WHILE ${condition()}`);emit('BEGIN');stack.push('WHILE');break;
   case 'END WHILE': if(stack.at(-1)!=='WHILE')errors.push(`${at}: no matching WHILE.`);else {stack.pop();emit('END',stack.length);}break;
   default:errors.push(`${at}: unsupported block.`);
  }
 });
 if(stack.length)errors.push(`Unclosed logic blocks: ${stack.join(', ')}`);
 (model.blocks||[]).forEach((b,i)=>{
  for(const key of ['where','condition','values','set','value']){
   const value=String(b[key]||'');
   for(const match of value.matchAll(/(?<!@)@([A-Za-z][A-Za-z0-9_]*)/g)){
    if(!known.has(match[1].toLowerCase()))errors.push(`Block ${i+1}: @${match[1]} is not a declared parameter or variable.`);
   }
  }
 });
 const comments=(v)=>String(v||'').replace(/[\r\n]+/g,' ').replace(/\*\//g,'').slice(0,500);
 const sql=`/*\n  Procedure : MobileCode_${name}_sp\n  Purpose   : ${comments(model.purpose)}\n  Author    : ${comments(model.author)}\n  Generated : Visual SP Builder (prototype, review before execution)\n*/\nCREATE OR ALTER PROCEDURE MobileCode_${name}_sp${params.length?'\n'+params.join(',\n'):''}\nAS\nBEGIN\n    SET NOCOUNT ON;\n    BEGIN TRY\n${body.join('\n')}\n        SELECT 0 AS MsgCode, N'Success' AS Msg;\n    END TRY\n    BEGIN CATCH\n        SELECT 1 AS MsgCode, ERROR_MESSAGE() AS Msg;\n    END CATCH\nEND;\nGO\n`;
 return {sql,errors};
}

/** Presentation-only structure hints, based on the same control blocks as the generator. */
export function getBlockStructure(blocks = []) {
 const stack=[];
 return blocks.map((block)=>{
  const type=block.type;
  if(type==='END IF'||type==='END WHILE') stack.pop();
  const depth=stack.length;
  const branch=stack.at(-1)||null;
  if(type==='IF'||type==='WHILE')stack.push(type);
  if(type==='ELSE' && stack.at(-1)==='IF')stack[stack.length-1]='ELSE';
  return {depth,branch};
 });
}
