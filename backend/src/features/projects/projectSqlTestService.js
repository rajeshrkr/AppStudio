'use strict';
const { explainError, withTechnical } = require('../../shared/errors/errorDetails');
const sql=require('mssql');
const {executeProcedureSingle,param}=require('../../shared/db/procedureClient');
const {dbContext}=require('../../shared/utils/requestContext');
const {AppError}=require('../../shared/errors/AppError');
const {decrypt}=require('./projectSqlConnectionService');
const identifier=/^[a-zA-Z_][a-zA-Z0-9_]*$/;
// identity: { userId?, deviceId? } of the app session (or Preview): filled into @UserID / @DeviceID when the procedure
// declares them; inputs the app sent under those names are ignored.
async function run(req,projectId,row,inputs,{persist=false,identity=null}={}){
 if(identity){
  inputs=Object.fromEntries(Object.entries(inputs||{}).filter(([k])=>!['userid','deviceid'].includes(String(k).replace(/^@/,'').toLowerCase())));
 }
 if(!identifier.test(row.SchemaName)||!identifier.test(row.ProcedureName))throw AppError.badRequest('Invalid procedure identifier');
 const r=await executeProcedureSingle('MobileCode_ProjectSqlConnection_GetSecretsp',[param.int('ProjectID',projectId),param.int('ConnectionID',Number(row.ConnectionID))],dbContext(req));
 if(!r||r.IsActive===false||r.IsActive===0)throw new AppError(403,'INACTIVE_CONNECTION','Connection is not active');
 const allowed=await executeProcedureSingle('MobileCode_AllowedTestDatabase_Check_sp',[param.nvarchar('DatabaseName',String(r.DatabaseName),128)],dbContext(req));
 if(!allowed || !allowed.IsAllowed)throw new AppError(403,'TEST_DB_NOT_ALLOWED','Database is not enabled in the Studio DB test allowlist');
 const pool=new sql.ConnectionPool({server:r.ServerName,port:r.PortNumber,database:r.DatabaseName,user:r.LoginName,password:decrypt(r.PasswordEncrypted),connectionTimeout:8000,requestTimeout:12000,pool:{max:1,min:0,idleTimeoutMillis:1000},options:{encrypt:!!r.EncryptConnection,trustServerCertificate:!!r.TrustServerCertificate}});
 try{
  await pool.connect();
  const names=Object.keys(inputs);
  if(names.some(n=>!identifier.test(n)))throw AppError.badRequest('Invalid input parameter name');
  // Start with the procedure so a visible procedure without parameters still returns a row.
  const metadata=await pool.request().input('schema',sql.NVarChar(128),row.SchemaName).input('name',sql.NVarChar(128),row.ProcedureName).query(`SELECT p.name AS name, t.name AS type, p.max_length AS maxLength, p.is_output AS isOutput FROM sys.procedures sp JOIN sys.schemas sc ON sc.schema_id=sp.schema_id LEFT JOIN sys.parameters p ON p.object_id=sp.object_id LEFT JOIN sys.types t ON t.user_type_id=p.user_type_id WHERE sc.name=@schema AND sp.name=@name ORDER BY p.parameter_id`);
  if(!metadata.recordset.length)throw AppError.badRequest('Stored procedure was not found or is not visible to the saved SQL login. Check the database, schema and SQL permissions.');
  const allowed=new Map(metadata.recordset.filter(p=>p.name).map(p=>[p.name.replace(/^@/,'').toLowerCase(),p]));
  if(names.some(n=>!allowed.has(n.toLowerCase())||allowed.get(n.toLowerCase()).isOutput))throw AppError.badRequest('Unknown or output-only parameter');
  if(identity){
   if(identity.userId!=null&&allowed.has('userid')&&!allowed.get('userid').isOutput){inputs={...inputs,UserID:String(identity.userId)};names.push('UserID');}
   if(identity.deviceId&&allowed.has('deviceid')&&!allowed.get('deviceid').isOutput){inputs={...inputs,DeviceID:String(identity.deviceId)};names.push('DeviceID');}
  }
  // Standalone tests roll back. Preview workflows need persisted results between calls;
  // let their procedures manage transactions without adding an outer transaction.
  const tx=persist?null:new sql.Transaction(pool);if(tx)await tx.begin();
  try{
   const request=tx?new sql.Request(tx):pool.request();request.timeout=12000;
   for(const name of names){const p=allowed.get(name.toLowerCase()); const value=inputs[name];
    // Explicitly support common input types; reject unsupported types instead of guessing.
    const type=String(p.type).toLowerCase();let sqlType;
    if(['varchar','char','nvarchar','nchar'].includes(type)){
     const unicode=['nvarchar','nchar'].includes(type);
     const length=p.maxLength===-1?sql.MAX:(unicode?Math.floor(p.maxLength/2):p.maxLength);
     // MAX inputs include base64 uploads. Keep a bounded payload while preserving SQL MAX.
     const maxCharacters=p.maxLength===-1?7*1024*1024:length;
     if(value!=null && String(value).length>maxCharacters)throw AppError.badRequest('Input exceeds the supported length for parameter '+name);
     sqlType=unicode?sql.NVarChar(length):sql.VarChar(length);
    }
    else if(['int','smallint','tinyint','bigint'].includes(type))sqlType=type==='bigint'?sql.BigInt:sql.Int;
    else if(type==='bit')sqlType=sql.Bit;
    else throw AppError.badRequest('Unsupported parameter type for test: '+type);
    request.input(name,sqlType,value===null||value===''?null:value);
   }
   const start=Date.now();const response=await request.execute(`${row.SchemaName}.${row.ProcedureName}`);
   if(tx)await tx.rollback();
   const resultSets=(response.recordsets||[]).map(rows=>({rowCount:rows.length,columns:Object.keys(rows[0]||{}),rows:rows.slice(0,100)}));
   return {durationMs:Date.now()-start,resultSets,truncated:response.recordsets?.some(rows=>rows.length>100)||false,warning:persist?'Executed against the development database; changes were not rolled back.':'Transaction rolled back; external effects cannot always be rolled back.'};
  }catch(e){if(tx)await tx.rollback().catch(()=>{});throw e;}
 }catch(e){
  if(e instanceof AppError)throw e;
  // SQL messages can contain submitted values; log only stable diagnostic fields.
  const number=e.number??e.originalError?.info?.number;
  console.error('[Allowed procedure test]',{code:e.code,number,projectId,allowedId:row.AllowedProcedureID});
  const ctx={source:'Project database',procedure:`${row.SchemaName}.${row.ProcedureName}`,userThrow:'project'};
  const fail=(status,code,message)=>withTechnical(new AppError(status,code,message),e,ctx);
  if(e.code==='ELOGIN')throw fail(422,'SQL_LOGIN_FAILED','SQL Server authentication failed. Verify the username and password in the project\'s saved SQL connection.');
  if(['ESOCKET','ECONNCLOSED','ENOTOPEN','EINSTLOOKUP'].includes(e.code))throw fail(503,'PROJECT_SQL_UNAVAILABLE','Unable to connect to the project SQL Server. Check the saved server, port, firewall and encryption settings.');
  if(e.code==='ETIMEOUT')throw fail(504,'SQL_TEST_TIMEOUT','The SQL connection or procedure test timed out. Check SQL Server connectivity and procedure execution time.');
  if([229,297].includes(number))throw fail(403,'SQL_TEST_PERMISSION_DENIED','The saved SQL login needs permission to read procedure metadata and execute this stored procedure.');
  if(number===2812)throw fail(422,'SQL_PROCEDURE_NOT_FOUND','The stored procedure was not found in the saved project database. Check the connection, schema and procedure name.');
  if([201,8144,8145].includes(number))throw fail(422,'SQL_TEST_PARAMETERS_INVALID','The supplied inputs do not match the stored procedure parameters. Refresh the procedure metadata and check the workflow input mappings.');
  if(number===266)throw fail(422,'SQL_TRANSACTION_MISMATCH','The procedure changed the caller\'s transaction count. For workflows that create or update data, use confirmed Development preview execution instead of a rollback test.');
  // The procedure's own THROW text (50000+) is shown as written; other SQL errors get a clear message.
  const explained=explainError(e,ctx);
  if(explained.code==='DATABASE_ERROR'||explained.code==='INTERNAL_ERROR')throw fail(502,'SQL_TEST_FAILED',`The stored procedure ${ctx.procedure} failed in the project database. Give the reference below to the administrator.`);
  throw explained;
 }
 finally{await pool.close().catch(()=>{});}
}
module.exports={run};
