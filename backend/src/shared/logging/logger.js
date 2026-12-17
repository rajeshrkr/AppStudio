'use strict';
const pino=require('pino');
// Only fatal infrastructure conditions reach stderr. Ordinary diagnostics are file-backed.
const logger=pino({level:process.env.NODE_ENV==='test'?'silent':'fatal',base:{service:'rnlcs-backend'},
 redact:{paths:['password','*.password','token','*.token','authorization','*.authorization'],censor:'[REDACTED]'}});
module.exports={logger};
