'use strict';

/**
 * External apps (Increment 95): the upload check of a hand-written Expo app ZIP, and the upload / download routes.
 * Nothing in an uploaded ZIP is run on upload; it is read as data. A rejected ZIP is never stored.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');
const request = require('supertest');
const JSZip = require('jszip');

process.env.EXTERNAL_APP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'external-apps-'));

const { checkUpload, profilesOf } = require('../../src/features/externalApps/zipCheck');
const { setProcedureExecutor } = require('../../src/shared/db/procedureClient');
const { errorHandler } = require('../../src/shared/errors/errorHandler');
const { externalAppZip } = require('../support/externalAppZip');

const PKG = 'com.acme.fieldsales';

describe('upload check', () => {
  test('a clean Expo app is Ready; node_modules / .git are left out; one top folder; profiles from eas.json + Studio APK', async () => {
    const zip = await externalAppZip({ files: { 'node_modules/left-pad/index.js': 'module.exports = 1;', '.git/HEAD': 'ref: refs/heads/main', '.env.example': 'API_URL=' } });
    const r = await checkUpload(zip, { androidPackage: PKG });
    expect(r.problems).toEqual([]);
    expect(r.status).toBe('Ready');
    expect(r.removed).toEqual(['.git', 'node_modules']);
    expect(r.app).toMatchObject({ name: 'Field Sales', version: '1.4.0', androidPackage: PKG, packageManager: 'npm', projectId: null });
    expect(r.app.profiles).toEqual([
      { name: 'base', apk: false, env: null },
      { name: 'preview', apk: true, env: null },
      { name: 'production', apk: false, env: null },
      { name: 'studio-apk', apk: true, env: null, studio: true },
    ]);
    const names = Object.keys((await JSZip.loadAsync(r.zip)).files).filter((n) => !n.endsWith('/'));
    expect(names.every((n) => n.startsWith('field-sales/'))).toBe(true);
    expect(names.some((n) => n.includes('node_modules') || n.includes('.git/'))).toBe(false);
    expect(names).toContain('field-sales/.env.example');
  });

  test('a ZIP without a top folder gets one', async () => {
    const r = await checkUpload(await externalAppZip({ top: '' }), { androidPackage: PKG });
    expect(r.status).toBe('Ready');
    expect(Object.keys((await JSZip.loadAsync(r.zip)).files).every((n) => n.startsWith('field-sales/'))).toBe(true);
  });

  test('secrets are refused, by file and by text, with where they are', async () => {
    const zip = await externalAppZip({
      files: {
        '.env': 'API_KEY=abc',
        'android/app/release.keystore': 'binary',
        'google-services.json': '{}',
        'src/db.js': "const cs = 'Server=erp01;Database=ERP;User Id=sa;Password=x;';",
        'src/api.js': "const url = 'https://admin:secret@erp.acme.local/api';",
      },
    });
    const r = await checkUpload(zip, { androidPackage: PKG });
    expect(r.status).toBe('Rejected');
    const text = r.problems.join('\n');
    expect(text).toContain('.env: environment file with values');
    expect(text).toContain('android/app/release.keystore: signing key or certificate');
    expect(text).toContain('google-services.json: Firebase configuration');
    expect(text).toContain('src/db.js: contains a database connection string');
    expect(text).toContain('src/api.js: contains a URL with a user name and password');
  });

  test('not an Expo app, wrong package, unsupported lockfiles, unsafe paths', async () => {
    const notExpo = await checkUpload(await externalAppZip({ files: { 'package.json': { name: 'x', dependencies: { react: '19.1.0' } } } }), { androidPackage: PKG });
    expect(notExpo.problems).toContain('package.json does not list "expo" in dependencies: only Expo apps can be built here.');

    const otherPkg = await checkUpload(await externalAppZip(), { androidPackage: 'com.acme.other' });
    expect(otherPkg.problems).toContain(`android.package is "${PKG}", but this app is registered as "com.acme.other".`);

    const pnpm = await checkUpload(await externalAppZip({ files: { 'pnpm-lock.yaml': 'lockfileVersion: 9' } }), { androidPackage: PKG });
    expect(pnpm.problems.join()).toContain('pnpm / bun lockfiles are not supported');

    const berry = await checkUpload(await externalAppZip({ files: { 'yarn.lock': '__metadata:\n  version: 8\n' }, omit: ['package-lock.json'] }), { androidPackage: PKG });
    expect(berry.problems.join()).toContain('Yarn 2 or later');

    const yarn1 = await checkUpload(await externalAppZip({ files: { 'yarn.lock': '# yarn lockfile v1\n' }, omit: ['package-lock.json'] }), { androidPackage: PKG });
    expect(yarn1).toMatchObject({ status: 'Ready', app: { packageManager: 'yarn' } });

    const zip = new JSZip();
    zip.file('../evil/package.json', '{}');
    const unsafe = await checkUpload(await zip.generateAsync({ type: 'nodebuffer' }), { androidPackage: PKG });
    expect(unsafe.problems[0]).toMatch(/^Unsafe path in the ZIP/);

    expect((await checkUpload(Buffer.from('not a zip'), { androidPackage: PKG })).problems).toEqual(['The file is not a valid ZIP.']);
  });

  test('a linked app and an app.config.js app are noted; no eas.json uses the Studio profile', async () => {
    const linked = await checkUpload(
      await externalAppZip({ files: { 'app.json': { expo: { name: 'Field Sales', slug: 'field-sales', owner: 'acme-mobile', android: { package: PKG }, extra: { eas: { projectId: 'proj-own-1' } } } } } }),
      { androidPackage: PKG },
    );
    expect(linked.app).toMatchObject({ owner: 'acme-mobile', projectId: 'proj-own-1' });
    expect(linked.notes.join()).toContain('builds keep this project and its signing key');

    const dynamic = await checkUpload(await externalAppZip({ omit: ['app.json', 'eas.json'], files: { 'app.config.js': 'module.exports = ({ config }) => ({ ...config, slug: "field-sales" });' } }), { androidPackage: PKG });
    expect(dynamic.status).toBe('Ready');
    expect(dynamic.app.dynamicConfig).toBe(true);
    expect(dynamic.notes.join('\n')).toContain('checked when the APK is built');
    expect(dynamic.notes.join('\n')).toContain('No eas.json: builds use the Studio APK profile "studio-apk"');
  });

  test('profilesOf follows "extends" and gradle commands', () => {
    expect(profilesOf({ build: { a: { android: { gradleCommand: ':app:assembleRelease' } }, b: { extends: 'a', env: { EXPO_PUBLIC_APP_ENV: 'test' } } } })).toEqual([
      { name: 'a', apk: true, env: null },
      { name: 'b', apk: true, env: 'test' },
    ]);
  });
});

describe('upload routes', () => {
  let calls;
  let app;
  let role;
  beforeEach(() => {
    calls = [];
    role = 'Project Manager';
    setProcedureExecutor(async (name, params) => {
      const p = Object.fromEntries(params.map((x) => [x.name, x.value]));
      calls.push({ name, p });
      if (name === 'MobileCode_ExternalApp_Get_sp') {
        if (p.UserID !== 7 && p.RoleName !== 'Admin') throw Object.assign(new Error('You are not a Project Manager of this app.'), { number: 50403 });
        return { recordsets: [[{ ExternalAppID: 3, AppName: 'Field Sales', AndroidPackage: PKG, IsActive: true }], [], []] };
      }
      if (name === 'MobileCode_ExternalAppVersion_Add_sp') return { recordsets: [[{ ExternalAppVersionID: 11 }]] };
      if (name === 'MobileCode_ExternalAppVersion_Get_sp') {
        const added = calls.find((c) => c.name === 'MobileCode_ExternalAppVersion_Add_sp');
        return { recordsets: [[{ ExternalAppVersionID: 11, AppName: 'Field Sales', VersionLabel: '1.4.0', FileName: added.p.FileName, Checksum: added.p.Checksum }]] };
      }
      throw new Error(`unexpected ${name}`);
    });
    app = express();
    app.use((req, res, next) => {
      req.user = { userId: role === 'Admin' ? 1 : 7, role, userName: 'pm' };
      next();
    });
    app.use('/api/external-apps', require('../../src/features/externalApps/externalAppRoutes'));
    app.use(errorHandler);
  });
  const upload = (zip, query = 'versionLabel=1.4.0&tested=1&notes=First') => request(app).post(`/api/external-apps/3/versions?${query}`).set('Content-Type', 'application/zip').send(zip);
  const storedFiles = () => (fs.existsSync(path.join(process.env.EXTERNAL_APP_DIR, '3')) ? fs.readdirSync(path.join(process.env.EXTERNAL_APP_DIR, '3')) : []);

  test('a rejected ZIP answers 422 with the points to fix and is not stored', async () => {
    const before = storedFiles().length;
    const res = await upload(await externalAppZip({ files: { '.env': 'TOKEN=1' } }));
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('UPLOAD_REJECTED');
    expect(res.body.problems.join()).toContain('.env: environment file with values');
    expect(storedFiles().length).toBe(before);
    expect(calls.map((c) => c.name)).toEqual(['MobileCode_ExternalApp_Get_sp']);
  });

  test('"tested locally" and a valid label are required', async () => {
    const zip = await externalAppZip();
    expect((await upload(zip, 'versionLabel=1.4.0')).status).toBe(400);
    expect((await upload(zip, 'versionLabel=../x&tested=1')).status).toBe(400);
    expect(calls).toEqual([]);
  });

  test('a Project Manager of another app cannot upload (checked before the ZIP is read)', async () => {
    setProcedureExecutor(async () => {
      throw Object.assign(new Error('You are not a Project Manager of this app.'), { number: 50403 });
    });
    const res = await upload(await externalAppZip());
    expect(res.status).toBe(403);
  });

  test('an accepted ZIP is stored by checksum, recorded, and downloads unchanged', async () => {
    const res = await upload(await externalAppZip({ files: { 'node_modules/x/index.js': '1' } }));
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ ExternalAppVersionID: 11, status: 'Ready' });
    const add = calls.find((c) => c.name === 'MobileCode_ExternalAppVersion_Add_sp').p;
    expect(add).toMatchObject({ ExternalAppID: 3, VersionLabel: '1.4.0', Notes: 'First', Status: 'Ready', TestedLocally: 1, PackageManager: 'npm', AppVersion: '1.4.0' });
    expect(add.FileName).toBe(`3/${add.Checksum}.zip`);
    expect(JSON.parse(add.EasProfilesJson).map((p) => p.name)).toEqual(['base', 'preview', 'production', 'studio-apk']);
    expect(JSON.parse(add.CheckResultJson).notes.join()).toContain('node_modules');

    const dl = await request(app).post('/api/external-apps/versions/11/download').buffer(true).parse((r, cb) => {
      const chunks = [];
      r.on('data', (c) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(dl.status).toBe(200);
    expect(dl.headers['content-disposition']).toBe('attachment; filename="Field-Sales-1.4.0.zip"');
    expect(require('crypto').createHash('sha256').update(dl.body).digest('hex')).toBe(add.Checksum);
  });

  test('only the Admin registers apps; the package must look like com.company.app', async () => {
    const body = { appName: 'Field Sales', androidPackage: PKG, managerIds: [7] };
    expect((await request(app).post('/api/external-apps').send(body)).status).toBe(403);
    role = 'Admin';
    const bad = await request(app).post('/api/external-apps').send({ ...body, androidPackage: 'Field Sales' });
    expect(bad.status).toBe(400);
    expect(calls).toEqual([]);
  });
});
