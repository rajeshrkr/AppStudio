'use strict';

/**
 * Code changes of a Studio project: an upload (changed files only, or the whole tested folder) is compared with the
 * downloaded app's manifest; only differing files are kept; they go on top of the generated app for every build;
 * a file the Studio changed since the download is a conflict (build stops; download keeps the Studio's file).
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const JSZip = require('jszip');

process.env.CODE_CHANGE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'codechanges-'));
jest.mock('../../src/shared/db/procedureClient', () => {
  const actual = jest.requireActual('../../src/shared/db/procedureClient');
  return { ...actual, executeProcedure: jest.fn(), executeProcedureSingle: jest.fn() };
});
const { executeProcedure, executeProcedureSingle } = require('../../src/shared/db/procedureClient');
const service = require('../../src/features/codeChanges/codeChangeService');

const sha = (text) => crypto.createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex');
const LOGIC_V1 = "export const logic = { onSave() { return 1; } };\n";
const SCREEN_V1 = 'export default function Permits() { return null; }\n';
const PKG = JSON.stringify({ name: 'permits', dependencies: { expo: '~58.0.17', zustand: '5.0.16' } }, null, 2);
/** A generated app as exportService gives it (result.files). */
const generated = (over = {}) => ({
  files: [
    { path: 'app.json', content: '{"expo":{"name":"Permits"}}\n' },
    { path: 'package.json', content: PKG },
    { path: 'screens/permits.jsx', content: SCREEN_V1 },
    { path: 'screens/permits.logic.js', content: LOGIC_V1 },
    ...Object.entries(over).map(([p, content]) => ({ path: p, content })),
  ],
});
const manifestOf = (result) => JSON.stringify({ files: result.files.map((f) => ({ path: f.path, sha256: sha(f.content) })) });

async function zipOf(entries) {
  const zip = new JSZip();
  Object.entries(entries).forEach(([p, content]) => zip.file(p, content));
  return zip.generateAsync({ type: 'nodebuffer' });
}

afterAll(() => fs.rmSync(process.env.CODE_CHANGE_DIR, { recursive: true, force: true }));

describe('Upload: only what differs from the downloaded app', () => {
  test('a whole tested folder (wrapped, with node_modules and Windows line ends): only real changes are kept', async () => {
    const studio = generated();
    const buffer = await zipOf({
      'permits-v1/mobilecode.manifest.json': manifestOf(studio),
      'permits-v1/package.json': JSON.stringify({ name: 'permits', dependencies: { expo: '~58.0.17', zustand: '5.0.16', dayjs: '1.11.13' } }),
      'permits-v1/package-lock.json': '{}',
      'permits-v1/app.json': '{"expo":{"name":"Permits","extra":{"eas":{"projectId":"x"}}}}\n',
      'permits-v1/screens/permits.jsx': SCREEN_V1.replace(/\n/g, '\r\n'), // same file, CRLF: not a change
      'permits-v1/screens/permits.logic.js': "export const logic = { onSave() { return 2; } };\n",
      'permits-v1/services/format.js': 'export const two = (n) => String(n).padStart(2, "0");\n',
      'permits-v1/node_modules/expo/index.js': 'x',
      'permits-v1/.expo/state.json': '{}',
    });
    const compared = service.compare(await service.readUpload(buffer), studio);
    expect(compared.comparedWith).toBe('Manifest');
    expect(compared.files.map((f) => [f.path, f.changeType])).toEqual([
      ['screens/permits.logic.js', 'Changed'],
      ['services/format.js', 'Added'],
    ]);
    expect(compared.files[0].baseSha256).toBe(sha(LOGIC_V1));
    expect(compared.packages).toEqual([{ name: 'dayjs', from: null, to: '1.11.13', section: 'dependencies' }]);
    expect(compared.ignored.map((i) => i.path)).toEqual(['app.json']);
  });

  test('changed files only, no manifest: compared with the Studio app as it is now', async () => {
    const buffer = await zipOf({ 'screens/permits.logic.js': 'export const logic = {};\n' });
    const compared = service.compare(await service.readUpload(buffer), generated());
    expect(compared.comparedWith).toBe('Current');
    expect(compared.files.map((f) => f.path)).toEqual(['screens/permits.logic.js']);
  });

  test('refused: not a ZIP, unsafe paths, secrets, bad package entries', async () => {
    await expect(service.readUpload(Buffer.from('hello'))).rejects.toThrow(/not a valid ZIP/);
    // A path that climbs out of the app folder never lands outside it (the ZIP reader cleans it, the check refuses it).
    const zip = new JSZip();
    zip.file('../evil.js', 'x');
    const read = await service.readUpload(await zip.generateAsync({ type: 'nodebuffer' }));
    expect(read.every((f) => !f.path.split('/').includes('..'))).toBe(true);
    expect(() => service.compare([{ path: 'services/keys.js', data: Buffer.from('export const key = "AKIAIOSFODNN7EXAMPLE";\n') }], generated())).toThrow(/looks like/);
    expect(() => service.compare([{ path: 'package.json', data: Buffer.from('{"dependencies":{"bad name!":"1"}}') }], generated())).toThrow(/not a valid package/);
  });
});

describe('Build: put on top of the generated app, unless the Studio changed the same file', () => {
  let loaded;
  beforeAll(async () => {
    const studio = generated();
    const upload = await zipOf({
      'mobilecode.manifest.json': manifestOf(studio),
      'package.json': JSON.stringify({ dependencies: { expo: '~58.0.17', zustand: '5.0.16', dayjs: '1.11.13' } }),
      'screens/permits.logic.js': "export const logic = { onSave() { return 2; } };\n",
      'services/format.js': 'export const two = 2;\n',
      'assets/logo.png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]),
    });
    const compared = service.compare(await service.readUpload(upload), studio);
    executeProcedureSingle.mockResolvedValueOnce({ CodeChangeSetID: 12 });
    await service.save(5, 7, 'Rounded totals', compared, {});
    const [, params] = executeProcedureSingle.mock.calls[0];
    const p = Object.fromEntries(params.map((x) => [x.name, x.value]));
    expect(p.ComparedWith).toBe('Manifest');
    const files = JSON.parse(p.FilesJson);
    loaded = {
      set: { CodeChangeSetID: 12, StoredFile: p.StoredFile, Checksum: p.Checksum, PackageChangesJson: p.PackageChangesJson, UploadedAtUtc: '2026-11-23T06:00:00Z', UploadedByName: 'Priya' },
      files: files.map((f) => ({ FilePath: f.path, ChangeType: f.changeType, BaseSha256: f.baseSha256, NewSha256: f.newSha256, SizeBytes: f.sizeBytes })),
    };
    expect(loaded.files.map((f) => f.FilePath)).toEqual(['assets/logo.png', 'screens/permits.logic.js', 'services/format.js']);
  });

  test('no conflict: changed files replace the Studio\'s, added files and packages are added, binary kept as is', async () => {
    const result = generated();
    const out = await service.applyToResult(result, loaded, 'build');
    const file = (p) => result.files.find((f) => f.path === p).content;
    expect(file('screens/permits.logic.js')).toMatch(/return 2/);
    expect(file('services/format.js')).toBe('export const two = 2;\n');
    expect(Buffer.isBuffer(file('assets/logo.png'))).toBe(true);
    expect(JSON.parse(file('package.json')).dependencies).toMatchObject({ dayjs: '1.11.13', expo: '~58.0.17' });
    expect(file(service.NOTE_FILE)).toMatch(/Changed: `screens\/permits.logic.js`/);
    expect(out.applied).toHaveLength(3);
    expect(out.skipped).toEqual([]);
  });

  test('the screen was redesigned after the download: the build stops; a download keeps the Studio\'s file', async () => {
    const redesigned = () => generated({}).files.map((f) => (f.path === 'screens/permits.logic.js' ? { ...f, content: "export const logic = { onSave() { return 'v2'; } };\n" } : f));
    await expect(service.applyToResult({ files: redesigned() }, loaded, 'build')).rejects.toMatchObject({ statusCode: 409, code: 'CODE_CHANGES_CONFLICT' });
    const result = { files: redesigned() };
    const out = await service.applyToResult(result, loaded, 'download');
    expect(out.skipped.map((c) => c.path)).toEqual(['screens/permits.logic.js']);
    expect(result.files.find((f) => f.path === 'screens/permits.logic.js').content).toMatch(/'v2'/);
    expect(result.files.find((f) => f.path === service.NOTE_FILE).content).toMatch(/Not included \(conflict\)/);
  });

  test('"Keep my version": with the base moved to the Studio\'s current file, the build uses the change again', async () => {
    const result = { files: generated().files.map((f) => (f.path === 'screens/permits.logic.js' ? { ...f, content: 'v2\n' } : f)) };
    const current = service.generatedHashes(result).get('screens/permits.logic.js');
    const resolved = { ...loaded, files: loaded.files.map((f) => (f.FilePath === 'screens/permits.logic.js' ? { ...f, BaseSha256: current } : f)) };
    const out = await service.applyToResult(result, resolved, 'build');
    expect(out.skipped).toEqual([]);
    expect(result.files.find((f) => f.path === 'screens/permits.logic.js').content).toMatch(/return 2/);
  });

  test('the stored file was changed on the server: refused', async () => {
    const full = path.join(process.env.CODE_CHANGE_DIR, loaded.set.StoredFile);
    const original = fs.readFileSync(full);
    fs.writeFileSync(full, Buffer.concat([original, Buffer.from('x')]));
    await expect(service.applyToResult(generated(), loaded, 'build')).rejects.toMatchObject({ code: 'CODE_CHANGES_CHANGED' });
    fs.writeFileSync(full, original);
  });
});

test('getSet maps the procedure result; none -> null', async () => {
  executeProcedure.mockResolvedValueOnce({ recordsets: [[], []] });
  expect(await service.getSet(5, {})).toBeNull();
  executeProcedure.mockResolvedValueOnce({ recordsets: [[{ CodeChangeSetID: 3 }], [{ FilePath: 'a.js' }]] });
  expect(await service.getSet(5, {}, 3)).toEqual({ set: { CodeChangeSetID: 3 }, files: [{ FilePath: 'a.js' }] });
});
