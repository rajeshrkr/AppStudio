'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(process.env.RNLCS_LOG_DIR || path.join(__dirname, '../../../../logs'));
const MAX_BYTES = Math.max(1024 * 1024, Number(process.env.RNLCS_LOG_MAX_MB || 50) * 1024 * 1024);
const RETENTION_DAYS = Math.max(1, Number(process.env.RNLCS_LOG_RETENTION_DAYS || 30));
// Call details (parameters, results) hold business data: kept for a shorter time than the log lines.
const CAPTURE_RETENTION_DAYS = Math.max(1, Math.min(RETENTION_DAYS, Number(process.env.RNLCS_CALL_CAPTURE_RETENTION_DAYS || 7)));
const CAPTURE_DIR = 'calls';
const cleanId = (v) => String(v ?? '').replace(/[^0-9]/g, '').slice(0, 12);
const dateUTC = () => new Date().toISOString().slice(0, 10);
const folder = (kind, projectId) => kind === 'studio' ? path.join(ROOT, 'StudioMonitor') : path.join(ROOT, 'AppMonitor', `Project_${cleanId(projectId)}`);
function append(entry) {
  const kind = entry.kind === 'app' && cleanId(entry.projectId) ? 'app' : 'studio';
  const dir = folder(kind, entry.projectId);
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const day = dateUTC();
    let suffix = 0, file;
    do {
      file = path.join(dir, `${day}${suffix ? `-${suffix}` : ''}.log`);
      suffix++;
    } while (fs.existsSync(file) && fs.statSync(file).size >= MAX_BYTES && suffix < 1000);
    // Strict allowlist for the log line: no bodies, credentials, parameter values, URL queries or stack traces.
    // Call details (masked parameters / results) go to their own file, see writeCapture.
    const safe = {timestamp:new Date().toISOString(), kind, projectId:kind==='app'?Number(entry.projectId):null,
      userId:Number.isSafeInteger(Number(entry.userId))?Number(entry.userId):null,
      screenId:Number.isSafeInteger(Number(entry.screenId))?Number(entry.screenId):null,
      correlationId:String(entry.correlationId||'').slice(0,64),method:String(entry.method||'').slice(0,12),
      path:String(entry.path||'').split('?')[0].slice(0,220), statusCode:Number(entry.statusCode)||0,
      durationMs:Number(entry.durationMs)||0, errorCode:String(entry.errorCode||'').slice(0,80)};
    // Error message shown to the user, and the technical block (read back for Admin only, see monitorRoutes).
    if (safe.statusCode >= 400 && entry.errorMessage) safe.errorMessage = String(entry.errorMessage).slice(0, 500);
    // Sent by the installed app (errors that never reached the server, see features/appLog): its own fields.
    if (entry.source === 'app') {
      safe.source = 'app';
      safe.level = 'error';
      safe.eventType = String(entry.eventType || '').slice(0, 20);
      safe.occurredAt = String(entry.occurredAt || '').slice(0, 30);
      safe.screen = String(entry.screen || '').slice(0, 120);
      safe.appVersion = String(entry.appVersion || '').slice(0, 30);
      safe.environment = String(entry.environment || '').slice(0, 20);
      safe.platform = String(entry.platform || '').slice(0, 20);
      if (entry.appUser) safe.appUser = String(entry.appUser).slice(0, 64);
      if (entry.errorMessage) safe.errorMessage = String(entry.errorMessage).slice(0, 500);
    }
    const technical = safe.statusCode >= 400 ? require('./errorDiagnostics').cleanTechnical(entry.technical) : null;
    if (technical) safe.technical = technical;
    // Server entry of an installed app's call: which app user made it.
    if (entry.source !== 'app' && entry.appUser) safe.appUser = String(entry.appUser).slice(0, 64);
    // Call details (already masked and capped by callCapture.js): in their own file, read only on request.
    if (kind === 'app' && entry.capture && typeof entry.capture === 'object' && safe.correlationId) {
      safe.operation = String(entry.capture.operation || '').slice(0, 260) || undefined;
      safe.captured = writeCapture(dir, day, safe, entry.capture);
    }
    fs.appendFileSync(file, JSON.stringify(safe)+'\n', {encoding:'utf8',mode:0o600});
  } catch (_) { /* Logging failure must not break business requests. */ }
}
function writeCapture(dir, day, safe, capture) {
  try {
    const cdir = path.join(dir, CAPTURE_DIR);
    fs.mkdirSync(cdir, { recursive: true, mode: 0o700 });
    const file = path.join(cdir, `${day}.log`);
    if (fs.existsSync(file) && fs.statSync(file).size >= MAX_BYTES) return false; // full for today: the log line stays
    const line = { timestamp: safe.timestamp, correlationId: safe.correlationId, userId: safe.userId, capture };
    fs.appendFileSync(file, JSON.stringify(line) + '\n', { encoding: 'utf8', mode: 0o600 });
    return true;
  } catch (_) {
    return false;
  }
}
/** Call details of one call (by correlation ID) on a UTC day and the next (an IST day spans two). Null when not kept. */
function readCapture({ projectId, correlationId, date }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date + 'T00:00:00Z'))) throw new Error('Invalid log date');
  const id = String(correlationId || '');
  if (!/^[A-Za-z0-9._:-]{1,64}$/.test(id)) return null;
  const cdir = path.join(folder('app', projectId), CAPTURE_DIR);
  const next = new Date(Date.parse(date + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
  const prev = new Date(Date.parse(date + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
  for (const day of [date, next, prev]) {
    const file = path.join(cdir, `${day}.log`);
    if (!fs.existsSync(file) || fs.statSync(file).size > MAX_BYTES + 262144) continue;
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i] || !lines[i].includes(id)) continue;
      try {
        const row = JSON.parse(lines[i]);
        if (row.correlationId === id) return row;
      } catch (_) { /* a broken line is skipped */ }
    }
  }
  return null;
}
function read({kind='app', projectId, date=dateUTC(), userId, status, limit=200}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date+'T00:00:00Z'))) throw new Error('Invalid log date');
  const dir = folder(kind, projectId);
  if (!fs.existsSync(dir)) return [];
  const names = fs.readdirSync(dir).filter(x=>new RegExp(`^${date}(?:-\\d+)?\\.log$`).test(x)).sort().reverse();
  const out=[];
  for(const name of names){
    const file=path.join(dir,name); if(fs.statSync(file).size>MAX_BYTES+65536) continue;
    const lines=fs.readFileSync(file,'utf8').split('\n').reverse();
    for(const line of lines){if(!line)continue;let row;try{row=JSON.parse(line);}catch(_){continue;}
      if(userId && Number(row.userId)!==Number(userId))continue;
      const failed=row.statusCode>=400||row.level==='error';
      if(status==='error' && !failed)continue;
      if(status==='success' && failed)continue;
      out.push(row);if(out.length>=limit)return out;
    }
  }
  return out;
}
function cleanup() {
  const cutoff = new Date(Date.now()-RETENTION_DAYS*86400000).toISOString().slice(0,10);
  for(const dir of [path.join(ROOT,'StudioMonitor'),path.join(ROOT,'AppMonitor')]){
    if(!fs.existsSync(dir))continue;
    const dirs=dir.endsWith('AppMonitor')?fs.readdirSync(dir).filter(n=>/^Project_\d+$/.test(n)).map(n=>path.join(dir,n)):[dir];
    for(const d of dirs){for(const name of fs.readdirSync(d)){if(/^\d{4}-\d{2}-\d{2}(?:-\d+)?\.log$/.test(name)&&name.slice(0,10)<cutoff){try{fs.unlinkSync(path.join(d,name));}catch(_){}}}}
  }
  // Call details: their own, shorter retention.
  const captureCutoff = new Date(Date.now()-CAPTURE_RETENTION_DAYS*86400000).toISOString().slice(0,10);
  const apps = path.join(ROOT,'AppMonitor');
  if(fs.existsSync(apps))for(const p of fs.readdirSync(apps).filter(n=>/^Project_\d+$/.test(n))){
    const cdir=path.join(apps,p,CAPTURE_DIR);if(!fs.existsSync(cdir))continue;
    for(const name of fs.readdirSync(cdir)){if(/^\d{4}-\d{2}-\d{2}\.log$/.test(name)&&name.slice(0,10)<captureCutoff){try{fs.unlinkSync(path.join(cdir,name));}catch(_){}}}
  }
}
module.exports={append,read,readCapture,cleanup,CAPTURE_RETENTION_DAYS};
