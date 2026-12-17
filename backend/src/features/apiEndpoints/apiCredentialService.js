 'use strict';
const crypto=require('node:crypto');
const {executeProcedure,param}=require('../../shared/db/procedureClient');
const {dbContext}=require('../../shared/utils/requestContext');
const {AppError}=require('../../shared/errors/AppError');
function key(){const raw=process.env.RNLCS_DATASOURCE_ENCRYPTION_KEY;if(!raw||raw.length<32)throw new AppError(503,'CREDENTIAL_KEY_MISSING','API credential encryption key is not configured.');return crypto.createHash('sha256').update(raw).digest();}
function encrypt(value){const iv=crypto.randomBytes(12);const cipher=crypto.createCipheriv('aes-256-gcm',key(),iv);const data=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);return [iv.toString('hex'),cipher.getAuthTag().toString('hex'),data.toString('hex')].join(':');}
function decrypt(value){const [iv,tag,data]=value.split(':');const decipher=crypto.createDecipheriv('aes-256-gcm',key(),Buffer.from(iv,'hex'));decipher.setAuthTag(Buffer.from(tag,'hex'));return Buffer.concat([decipher.update(Buffer.from(data,'hex')),decipher.final()]).toString('utf8');}
async function save(req,projectId,endpointId,body){await executeProcedure('MobileCode_ProjectApiCredential_Save_sp',[
 param.int('ProjectID',projectId),param.int('EndpointID',endpointId),param.nvarchar('AuthType',body.authType,12),
 param.nvarchar('HeaderName',body.authType==='ApiKey'?body.headerName:null,64),
 param.nvarchar('UsernameEncrypted',body.authType==='Basic'?encrypt(body.username):null),
 param.nvarchar('SecretEncrypted',encrypt(body.secret)),param.int('UpdatedBy',req.user.userId)
],dbContext(req));}
async function remove(req,projectId,endpointId){await executeProcedure('MobileCode_ProjectApiCredential_Remove_sp',[
 param.int('ProjectID',projectId),param.int('EndpointID',endpointId)],dbContext(req));}
async function getHeaders(req,projectId,endpointId){const result=await executeProcedure('MobileCode_ProjectApiCredential_Get_sp',[
 param.int('ProjectID',projectId),param.int('EndpointID',endpointId)],dbContext(req));
 const c=result.recordsets[0]?.[0];if(!c)return {};
 const secret=decrypt(c.SecretEncrypted);
 if(c.AuthType==='Bearer')return {Authorization:'Bearer '+secret};
 if(c.AuthType==='Basic')return {Authorization:'Basic '+Buffer.from(decrypt(c.UsernameEncrypted)+':'+secret).toString('base64')};
 if(c.AuthType==='ApiKey'&&/^[A-Za-z][A-Za-z0-9-]{0,63}$/.test(c.HeaderName)&&!['host','content-length','connection','transfer-encoding','authorization','cookie','accept'].includes(c.HeaderName.toLowerCase()))return {[c.HeaderName]:secret};
 throw AppError.forbidden('Invalid stored API credential configuration.');
}
module.exports={save,remove,getHeaders,encrypt,decrypt};
