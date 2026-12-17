'use strict';
const { explainError, withTechnical } = require('../../shared/errors/errorDetails');
const crypto=require('node:crypto');
const sql=require('mssql');
const {executeProcedure,executeProcedureSingle,param}=require('../../shared/db/procedureClient');
const {dbContext}=require('../../shared/utils/requestContext');
const {AppError}=require('../../shared/errors/AppError');
function key(){const raw=process.env.RNLCS_DATASOURCE_ENCRYPTION_KEY||'';if(!/^[0-9a-fA-F]{64}$/.test(raw))throw new AppError(503,'CONFIGURATION','Set RNLCS_DATASOURCE_ENCRYPTION_KEY to 64 hex characters on backend.');return Buffer.from(raw,'hex');}
function encrypt(value){const iv=crypto.randomBytes(12), cipher=crypto.createCipheriv('aes-256-gcm',key(),iv);const body=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);return [iv.toString('hex'),cipher.getAuthTag().toString('hex'),body.toString('hex')].join(':');}
function decrypt(value){const [iv,tag,body]=value.split(':');const decipher=crypto.createDecipheriv('aes-256-gcm',key(),Buffer.from(iv,'hex'));decipher.setAuthTag(Buffer.from(tag,'hex'));return Buffer.concat([decipher.update(Buffer.from(body,'hex')),decipher.final()]).toString('utf8');}
async function list(req,projectId){const r=await executeProcedure('MobileCode_ProjectSqlConnection_Listsp',[param.int('ProjectID',projectId)],dbContext(req));return (r.recordsets[0]||[]).filter(row => row.IsActive === true || row.IsActive === 1);}
async function save(req,projectId,b){return executeProcedureSingle('MobileCode_ProjectSqlConnection_Savesp',[
param.int('ProjectID',projectId),param.nvarchar('DataSourceName',b.dataSourceName,100),param.nvarchar('ServerName',b.server,255),param.int('PortNumber',b.port),param.nvarchar('DatabaseName',b.database,128),param.nvarchar('LoginName',b.user,128),param.nvarchar('PasswordEncrypted',encrypt(b.password)),param.bit('EncryptConnection',b.encrypt),param.bit('TrustServerCertificate',b.trustServerCertificate),param.int('CreatedBy',req.user.userId)],dbContext(req));}
async function testAndDiscover(b,action){
 const pool=new sql.ConnectionPool({server:b.server,port:b.port,database:b.database,user:b.user,password:b.password,connectionTimeout:10000,requestTimeout:15000,pool:{max:1,min:0,idleTimeoutMillis:1000},options:{encrypt:b.encrypt,trustServerCertificate:b.trustServerCertificate}});
 try {
  await pool.connect();
  if(action==='test')return {connected:true};
  // Metadata-only discovery: never execute an application stored procedure.
  const result=await pool.request().query(`SELECT s.name AS [schema], p.name AS [name]
    FROM sys.procedures AS p INNER JOIN sys.schemas AS s ON s.schema_id=p.schema_id
    WHERE p.is_ms_shipped=0 AND s.name NOT IN ('sys','INFORMATION_SCHEMA')
    ORDER BY s.name,p.name`);
  return {items:(result.recordset||[]).map(r=>({schema:r.schema,name:r.name}))};
 } catch(err) {
  console.error('[Project SQL discovery]',{action,server:b.server,database:b.database,code:err.code,number:err.number,message:err.message});
  if(err.code==='ELOGIN')throw new AppError(422,'SQL_LOGIN_FAILED','SQL Server authentication failed. Verify the saved SQL username and password.');
  if(['ETIMEOUT','ESOCKET','ECONNCLOSED','ENOTOPEN'].includes(err.code))throw new AppError(503,'PROJECT_SQL_UNAVAILABLE','Unable to connect to the project SQL Server. Check server, port, firewall and encryption settings.');
  if(err.number===229 || err.number===297)throw new AppError(403,'SQL_METADATA_DENIED','The SQL login cannot read stored procedure metadata in this database.');
  const ctx={source:'Project database',database:b.database,operation:action==='test'?'Connection test':'Procedure discovery'};
  const e=explainError(err,ctx);
  if(e.code==='DATABASE_ERROR'||e.code==='INTERNAL_ERROR')throw withTechnical(new AppError(502,'PROJECT_SQL_DISCOVERY_FAILED',`Could not read the stored procedure list from database ${b.database||''}. Give the reference below to the administrator.`),err,ctx);
  throw e;
 } finally {await pool.close().catch(()=>{});}
}
async function discoverSaved(req,projectId,connectionId){const r=await executeProcedureSingle('MobileCode_ProjectSqlConnection_GetSecretsp',[param.int('ProjectID',projectId),param.int('ConnectionID',connectionId)],dbContext(req));if(!r)throw new AppError(404,'NOT_FOUND','Active SQL connection not found for this project.');return testAndDiscover({server:r.ServerName,port:r.PortNumber,database:r.DatabaseName,user:r.LoginName,password:decrypt(r.PasswordEncrypted),encrypt:!!r.EncryptConnection,trustServerCertificate:!!r.TrustServerCertificate},'discover');}
/**
 * Parameters of one procedure on a saved project connection, read from sys.parameters (metadata only;
 * the procedure is never executed). Used by "Generate form from stored procedure".
 * Returns [{ name, type, maxLength (characters, -1 = MAX), precision, scale, isOutput }].
 */
async function describeProcedure(req,projectId,connectionId,schema,name,{includeDefinition=false}={}){
 const r=await executeProcedureSingle('MobileCode_ProjectSqlConnection_GetSecretsp',[param.int('ProjectID',projectId),param.int('ConnectionID',connectionId)],dbContext(req));
 if(!r)throw new AppError(404,'NOT_FOUND','Active SQL connection not found for this project.');
 const pool=new sql.ConnectionPool({server:r.ServerName,port:r.PortNumber,database:r.DatabaseName,user:r.LoginName,password:decrypt(r.PasswordEncrypted),connectionTimeout:10000,requestTimeout:15000,pool:{max:1,min:0,idleTimeoutMillis:1000},options:{encrypt:!!r.EncryptConnection,trustServerCertificate:!!r.TrustServerCertificate}});
 try{
  await pool.connect();
  if(includeDefinition){
   const source=await pool.request().input('schema',sql.NVarChar(128),schema).input('name',sql.NVarChar(128),name).query(`SELECT m.definition FROM sys.procedures sp INNER JOIN sys.schemas sc ON sc.schema_id=sp.schema_id LEFT JOIN sys.sql_modules m ON m.object_id=sp.object_id WHERE sc.name=@schema AND sp.name=@name AND sp.is_ms_shipped=0`);
   if(!source.recordset?.length)throw new AppError(404,'NOT_FOUND','Stored procedure not found or not visible on this connection.');
   return {definition:source.recordset[0].definition||null};
  }
  const result=await pool.request().input('schema',sql.NVarChar(128),schema).input('name',sql.NVarChar(128),name).query(`SELECT p.name AS name, t.name AS type, p.max_length AS maxLength, p.precision AS precision, p.scale AS scale, p.is_output AS isOutput
    FROM sys.parameters AS p INNER JOIN sys.procedures AS sp ON sp.object_id=p.object_id INNER JOIN sys.schemas AS sc ON sc.schema_id=sp.schema_id
    INNER JOIN sys.types AS t ON t.user_type_id=p.user_type_id
    WHERE sc.name=@schema AND sp.name=@name ORDER BY p.parameter_id`);
  return (result.recordset||[]).map(p=>{const type=String(p.type).toLowerCase();const unicode=['nvarchar','nchar','ntext'].includes(type);
   return {name:String(p.name).replace(/^@/,''),type,maxLength:p.maxLength===-1?-1:(unicode?Math.floor(p.maxLength/2):p.maxLength),precision:p.precision,scale:p.scale,isOutput:!!p.isOutput};});
 }catch(err){
  if(err instanceof AppError)throw err;
  console.error('[Project SQL describe]',{projectId,connectionId,code:err.code,number:err.number,message:err.message});
  throw new AppError(502,'PROJECT_SQL_DESCRIBE_FAILED','Could not read the procedure parameters. Check the backend log for the SQL error.');
 }finally{await pool.close().catch(()=>{});}
}
async function update(req,projectId,connectionId,b){return executeProcedureSingle('MobileCode_ProjectSqlConnection_Updatesp',[
param.int('ProjectID',projectId),param.int('ConnectionID',connectionId),param.nvarchar('DataSourceName',b.dataSourceName,100),param.nvarchar('ServerName',b.server,255),param.int('PortNumber',b.port),param.nvarchar('DatabaseName',b.database,128),param.nvarchar('LoginName',b.user,128),param.nvarchar('PasswordEncrypted',encrypt(b.password)),param.bit('EncryptConnection',b.encrypt),param.bit('TrustServerCertificate',b.trustServerCertificate)],dbContext(req));}
async function remove(req,projectId,connectionId){await executeProcedure('MobileCode_ProjectSqlConnection_Removesp',[param.int('ProjectID',projectId),param.int('ConnectionID',connectionId)],dbContext(req));}
module.exports={list,save,update,remove,testAndDiscover,discoverSaved,describeProcedure,decrypt};
