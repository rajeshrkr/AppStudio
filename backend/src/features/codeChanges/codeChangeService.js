'use strict';
/**
 * Code changes of a Studio project: the app is downloaded (Export Expo Project), changed by hand and tested with Expo;
 * the Project Manager uploads the changed files (or the whole tested folder). The Studio keeps only the files that
 * differ from what it generated and puts them on top of the generated app for every export and build, until they are
 * removed or replaced.
 *
 * Compared with: the downloaded app's mobilecode.manifest.json when the upload has it (what the Studio generated at
 * download time), otherwise the Studio's current app. Windows line ends (CRLF) do not count as a change.
 *
 * Conflict: the Studio's own file at that path is no longer the one the change was made on (e.g. the screen was
 * redesigned after the download). A build stops until the Project Manager downloads again and redoes the change, or
 * keeps the changed file ("Keep my version").
 *
 * Not taken from the upload: app.json and eas.json (the Studio manages the app's package, version and build profiles),
 * package-lock.json (made again at build), node_modules and other build folders. In package.json only added or changed
 * package versions count; they are listed in the build request so the Admin sees them before approving.
 */
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const JSZip = require('jszip');
const { findSecret, MANIFEST_PATH } = require('rnlcs-generator');
const { executeProcedure, executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { AppError } = require('../../shared/errors/AppError');

const NOTE_FILE = 'CODE_CHANGES.md';
const MAX_ZIP_BYTES = 30 * 1024 * 1024;
const MAX_UNZIPPED_BYTES = 80 * 1024 * 1024;
const MAX_ENTRIES = 5000;
const MAX_CHANGED_FILES = 500;
const SKIP_FOLDERS = new Set(['node_modules', '.expo', '.expo-shared', 'dist', 'web-build', 'android', 'ios', '.git', '.vscode', '.idea', '__MACOSX', 'build']);
const SKIP_FILES = new Set(['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', '.DS_Store', 'Thumbs.db', NOTE_FILE]);
const STUDIO_FILES = new Set(['app.json', 'eas.json']);
const APP_FOLDERS = new Set(['app', 'screens', 'components', 'services', 'theme', 'assets', 'shared']);
const TEXT_EXT = /\.(js|jsx|ts|tsx|mjs|cjs|json|md|txt|css|html|xml|svg|yml|yaml|env|gitignore)$/i;

const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');
const rootDir = () => process.env.CODE_CHANGE_DIR || path.resolve(__dirname, '../../../data/code-changes');
const isText = (filePath, buffer) => TEXT_EXT.test(filePath) || path.basename(filePath).startsWith('.') || !buffer.includes(0);
/** Content as the Studio would hash it: text with LF line ends. */
const normalize = (filePath, buffer) => (isText(filePath, buffer) ? Buffer.from(buffer.toString('utf8').replace(/\r\n/g, '\n'), 'utf8') : buffer);

// ---------------------------------------------------------------- reading an upload

/** Folder inside the ZIP that is the app: where its manifest or package.json is, or a single wrapping folder. */
function appRoot(paths) {
  const at = (name) =>
    paths
      .filter((p) => p === name || p.endsWith(`/${name}`))
      .map((p) => p.slice(0, p.length - name.length))
      .sort((a, b) => a.length - b.length)[0];
  const marked = at(MANIFEST_PATH) ?? at('package.json');
  if (marked !== undefined) return marked;
  const tops = new Set(paths.map((p) => p.split('/')[0]));
  if (tops.size === 1) {
    const [top] = tops;
    if (paths.every((p) => p.includes('/')) && !APP_FOLDERS.has(top)) return `${top}/`;
  }
  return '';
}

/** The ZIP's files under the app folder: [{ path, data }], plus the folders and files left out. */
async function readUpload(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw AppError.badRequest('Choose the ZIP with the changed files.');
  if (buffer.length > MAX_ZIP_BYTES) throw AppError.badRequest('The ZIP is larger than 30 MB. Leave out node_modules and build folders.');
  let zip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw AppError.badRequest('The file is not a valid ZIP.');
  }
  const entries = Object.values(zip.files).filter((e) => !e.dir);
  if (entries.length > MAX_ENTRIES) throw AppError.badRequest('The ZIP has too many files. Leave out node_modules and build folders.');
  const names = entries.map((e) => e.name.replace(/\\/g, '/'));
  for (const name of names) {
    if (name.startsWith('/') || /^[A-Za-z]:/.test(name) || name.split('/').includes('..')) throw AppError.badRequest(`Invalid path in the ZIP: ${name}`);
  }
  const root = appRoot(names.filter((n) => !n.split('/').some((part) => SKIP_FOLDERS.has(part))));
  const files = [];
  let total = 0;
  for (const entry of entries) {
    const name = entry.name.replace(/\\/g, '/');
    if (!name.startsWith(root)) continue;
    const rel = name.slice(root.length);
    const parts = rel.split('/');
    if (!rel || parts.some((part) => SKIP_FOLDERS.has(part)) || SKIP_FILES.has(parts[parts.length - 1]) || /\.log$/i.test(rel) || /^\.env/.test(parts[parts.length - 1])) continue;
    const data = await entry.async('nodebuffer');
    total += data.length;
    if (total > MAX_UNZIPPED_BYTES) throw AppError.badRequest('The ZIP content is larger than 80 MB.');
    files.push({ path: rel, data });
  }
  return files;
}

// ---------------------------------------------------------------- comparing

/** path -> sha256 of the Studio's generated app (result.files). */
function generatedHashes(result) {
  return new Map(result.files.map((f) => [f.path, sha256(Buffer.from(f.content, 'utf8'))]));
}

const dependencySections = ['dependencies', 'devDependencies'];

/** Added or changed package versions of the uploaded package.json against the Studio's. */
function packageChanges(uploadedText, generatedText) {
  let uploaded;
  try {
    uploaded = JSON.parse(uploadedText);
  } catch {
    throw AppError.badRequest('package.json in the ZIP is not valid JSON.');
  }
  const generated = JSON.parse(generatedText || '{}');
  const changes = [];
  for (const section of dependencySections) {
    const mine = uploaded[section] || {};
    const studio = generated[section] || {};
    for (const [name, version] of Object.entries(mine)) {
      if (typeof version !== 'string' || !/^(@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i.test(name) || version.length > 100) {
        throw AppError.badRequest(`package.json: "${name}" is not a valid package entry.`);
      }
      if (studio[name] !== version) changes.push({ name, from: studio[name] || null, to: version, section });
    }
  }
  return changes;
}

/**
 * Compares an upload with the Studio's app. Returns
 * { files: [{ path, changeType, baseSha256, newSha256, sizeBytes, data }], packages, ignored: [{ path, reason }], comparedWith }.
 */
function compare(uploaded, result) {
  const generated = generatedHashes(result);
  const manifestFile = uploaded.find((f) => f.path === MANIFEST_PATH);
  let base = generated;
  let comparedWith = 'Current';
  if (manifestFile) {
    try {
      const manifest = JSON.parse(manifestFile.data.toString('utf8'));
      if (Array.isArray(manifest.files)) {
        base = new Map(manifest.files.map((f) => [f.path, f.sha256]));
        comparedWith = 'Manifest';
      }
    } catch {
      /* unreadable manifest: compared with the current app */
    }
  }
  const files = [];
  const ignored = [];
  let packages = [];
  for (const f of uploaded) {
    if (f.path === MANIFEST_PATH) continue;
    const data = normalize(f.path, f.data);
    const newSha = sha256(data);
    if (f.path === 'package.json') {
      packages = packageChanges(data.toString('utf8'), (result.files.find((g) => g.path === 'package.json') || {}).content);
      continue;
    }
    const baseSha = base.get(f.path) || null;
    if (baseSha === newSha) continue;
    if (STUDIO_FILES.has(f.path)) {
      ignored.push({ path: f.path, reason: 'Managed by the Studio (app name, package, version, build profiles): change it in the project settings.' });
      continue;
    }
    if (isText(f.path, data)) {
      const kind = findSecret(data.toString('utf8'));
      if (kind) throw AppError.badRequest(`${f.path} contains what looks like a ${kind}. Remove it: secrets never go into the app.`);
    }
    files.push({ path: f.path, changeType: baseSha ? 'Changed' : 'Added', baseSha256: baseSha, newSha256: newSha, sizeBytes: data.length, data });
  }
  if (files.length > MAX_CHANGED_FILES) throw AppError.badRequest(`More than ${MAX_CHANGED_FILES} changed files. Upload only what was changed.`);
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { files, packages, ignored, comparedWith };
}

/** Files whose Studio version is no longer the one they were changed on: [{ path, reason }]. */
function findConflicts(files, result) {
  const generated = generatedHashes(result);
  return files
    .map((f) => {
      const now = generated.get(f.FilePath ?? f.path) || null;
      const was = f.BaseSha256 ?? f.baseSha256 ?? null;
      if (now === was) return null;
      const reason = !was
        ? 'The Studio now creates this file too.'
        : !now
          ? 'The Studio no longer creates this file (e.g. the screen was removed).'
          : "The Studio's version of this file changed since the download (e.g. the screen was redesigned).";
      return { path: f.FilePath ?? f.path, reason, currentSha256: now };
    })
    .filter(Boolean);
}

// ---------------------------------------------------------------- storage

async function saveZip(projectId, files) {
  const zip = new JSZip();
  files.forEach((f) => zip.file(f.path, f.data, { date: new Date('2020-01-01T00:00:00Z'), createFolders: false }));
  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  const checksum = sha256(buffer);
  const storedFile = `${Number(projectId)}/${checksum}.zip`;
  const full = path.join(rootDir(), storedFile);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, buffer);
  return { storedFile, checksum, buffer };
}

/** The stored ZIP of a set, checked against its checksum. */
async function readZip(set) {
  const full = path.resolve(rootDir(), set.StoredFile);
  if (!full.startsWith(path.resolve(rootDir()) + path.sep)) throw new Error('Invalid stored file name.');
  const buffer = await fs.readFile(full).catch(() => null);
  if (!buffer) throw new AppError(409, 'CODE_CHANGES_MISSING', 'The code changes file is missing on the server. Upload the changes again.');
  if (sha256(buffer) !== String(set.Checksum).trim()) throw new AppError(409, 'CODE_CHANGES_CHANGED', 'The code changes file was changed on the server. Upload the changes again.');
  return buffer;
}

async function fileContents(set) {
  const zip = await JSZip.loadAsync(await readZip(set));
  const out = new Map();
  for (const entry of Object.values(zip.files)) if (!entry.dir) out.set(entry.name, await entry.async('nodebuffer'));
  return out;
}

// ---------------------------------------------------------------- database

/** { set, files } of the project's current changes, or of one set (a build request's); null when none. */
async function getSet(projectId, ctx, setId = null) {
  const r = await executeProcedure('MobileCode_CodeChange_Get_sp', [param.int('ProjectID', projectId), param.int('CodeChangeSetID', setId)], ctx);
  const set = (r.recordsets[0] || [])[0];
  if (!set) return null;
  return { set, files: r.recordsets[1] || [] };
}

async function save(projectId, userId, note, compared, ctx) {
  const { storedFile, checksum } = await saveZip(projectId, compared.files);
  const filesJson = JSON.stringify(compared.files.map(({ path: p, changeType, baseSha256, newSha256, sizeBytes }) => ({ path: p, changeType, baseSha256, newSha256, sizeBytes })));
  const row = await executeProcedureSingle(
    'MobileCode_CodeChange_Save_sp',
    [
      param.int('ProjectID', projectId),
      param.int('UserID', userId),
      param.nvarchar('Note', note || null, 500),
      param.nvarchar('StoredFile', storedFile, 300),
      param.nvarchar('Checksum', checksum, 64),
      param.nvarchar('PackageChangesJson', JSON.stringify(compared.packages), -1),
      param.nvarchar('ComparedWith', compared.comparedWith, 20),
      param.nvarchar('FilesJson', filesJson, -1),
    ],
    ctx,
  );
  return row.CodeChangeSetID;
}

async function remove(projectId, userId, ctx) {
  await executeProcedure('MobileCode_CodeChange_Remove_sp', [param.int('ProjectID', projectId), param.int('UserID', userId)], ctx);
}

async function resolve(projectId, userId, filePath, baseSha256, ctx) {
  await executeProcedure(
    'MobileCode_CodeChange_Resolve_sp',
    [param.int('ProjectID', projectId), param.int('UserID', userId), param.nvarchar('FilePath', filePath, 400), param.nvarchar('BaseSha256', baseSha256 || null, 64)],
    ctx,
  );
}

// ---------------------------------------------------------------- applying to the generated app

const parsePackages = (json) => {
  try {
    const list = JSON.parse(json || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

/**
 * Puts a set's changes on top of the generated app (result.files, changed in place).
 *   mode 'build':    any conflict stops it (AppError 409 with the files).
 *   mode 'download': conflicting files keep the Studio's version; CODE_CHANGES.md lists them.
 * Returns { setId, applied: [{ path, changeType }], packages, skipped: [{ path, reason }] }.
 */
async function applyToResult(result, loaded, mode) {
  const { set, files } = loaded;
  const conflicts = findConflicts(files, result);
  if (mode === 'build' && conflicts.length) {
    throw new AppError(
      409,
      'CODE_CHANGES_CONFLICT',
      `Code changes conflict with the Studio's current app (${conflicts.length} file${conflicts.length === 1 ? '' : 's'}): ${conflicts.map((c) => c.path).join(', ')}. Open the project's Code Changes tab: download again and redo the change, or keep your version.`,
      conflicts.map((c) => ({ field: c.path, message: c.reason })),
    );
  }
  const skip = new Set(conflicts.map((c) => c.path));
  const contents = await fileContents(set);
  const applied = [];
  for (const f of files) {
    if (skip.has(f.FilePath)) continue;
    const data = contents.get(f.FilePath);
    if (!data || sha256(data) !== f.NewSha256) throw new AppError(409, 'CODE_CHANGES_CHANGED', `The stored change of ${f.FilePath} is missing or was changed on the server. Upload the changes again.`);
    const content = isText(f.FilePath, data) ? data.toString('utf8') : data;
    const at = result.files.findIndex((g) => g.path === f.FilePath);
    if (at >= 0) result.files[at] = { path: f.FilePath, content };
    else result.files.push({ path: f.FilePath, content });
    applied.push({ path: f.FilePath, changeType: f.ChangeType });
  }
  const packages = parsePackages(set.PackageChangesJson);
  if (packages.length) {
    const pkgFile = result.files.find((g) => g.path === 'package.json');
    const pkg = JSON.parse(pkgFile.content);
    packages.forEach((p) => {
      pkg[p.section] = { ...(pkg[p.section] || {}), [p.name]: p.to };
    });
    pkgFile.content = `${JSON.stringify(pkg, null, 2)}\n`;
  }
  const lines = [
    '# Code changes',
    '',
    `Files changed by hand after download and uploaded to the Studio (change set ${set.CodeChangeSetID}, ${String(set.UploadedAtUtc || '').slice(0, 10)} by ${set.UploadedByName || set.UploadedBy}).`,
    'They are put on top of the generated app for every export and build. `mobilecode.manifest.json` still lists the Studio\'s own files.',
    '',
    ...applied.map((a) => `- ${a.changeType}: \`${a.path}\``),
    ...packages.map((p) => `- Package ${p.from ? `changed: \`${p.name}\` ${p.from} → ${p.to}` : `added: \`${p.name}\` ${p.to}`}`),
    ...(conflicts.length ? ['', '## Not included (conflict)', '', "The Studio's file changed since these were edited; this download has the Studio's version. Redo the change, or choose \"Keep my version\" in the Code Changes tab.", '', ...conflicts.map((c) => `- \`${c.path}\`: ${c.reason}`)] : []),
    '',
  ];
  result.files.push({ path: NOTE_FILE, content: lines.join('\n') });
  result.files.sort((a, b) => a.path.localeCompare(b.path));
  return { setId: set.CodeChangeSetID, applied, packages, skipped: conflicts };
}

module.exports = { readUpload, compare, findConflicts, getSet, save, remove, resolve, applyToResult, readZip, generatedHashes, sha256, NOTE_FILE };
