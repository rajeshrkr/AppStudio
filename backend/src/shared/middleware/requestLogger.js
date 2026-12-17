'use strict';
const { append } = require('../logging/fileMonitor');
function requestLogger(req,res,next){
 const started=process.hrtime.bigint();
 // Routes that answer an error directly (res.status(4xx).json({error:{message}})) are recorded with their message too.
 const json=res.json.bind(res);
 res.json=(body)=>{if(res.statusCode>=400&&body&&body.error&&!res.locals.monitorErrorMessage)res.locals.monitorErrorMessage=String(body.error.message||'');return json(body);};
 res.on('finish',()=>{
   if(req.path==='/api/health' || req.path.startsWith('/api/monitor')) return;
   // An app sending its own log: the entries themselves are what App Monitor shows, not this upload.
   if(/^\/api\/app\/\d+\/logs$/.test(req.originalUrl.split("?")[0]) && res.statusCode<500) return;
   // Ignore ordinary web navigation/cache requests in the operational monitor.
   if(!req.originalUrl.startsWith('/api/')) return;
   const m=req.originalUrl.match(/^\/api\/projects\/(\d+)(?:\/|$)/);
   const projectId=req.monitorProjectId || (m ? Number(m[1]):null);
   append({kind:projectId?'app':'studio',projectId,userId:req.user?.userId,
     screenId:req.monitorScreenId,correlationId:req.correlationId,method:req.method,
     path:req.path,statusCode:res.statusCode,errorCode:res.locals.monitorErrorCode||(res.statusCode>=400?`HTTP_${res.statusCode}`:''),
     errorMessage:res.statusCode>=400?res.locals.monitorErrorMessage:'',technical:res.statusCode>=400?res.locals.monitorTechnical:null,
     appUser:req.appSession?req.appSession.userId:undefined,capture:req.monitorCapture, durationMs:Math.round(Number(process.hrtime.bigint()-started)/1e5)/10});
 });next();
}
module.exports={requestLogger};
