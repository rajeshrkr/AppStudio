'use strict';

/**
 * Project assets: every upload is stored as WebP in its category's fixed size (icons 192 x 192), metadata dropped;
 * assets have a key; Replace keeps the key; older uploads are converted; an asset used by a screen cannot be removed.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'assets-'));
process.env.STUDIO_RESOURCE_ROOT = ROOT;
process.env.JWT_SECRET = 'unit-test-secret-value-at-least-32-characters';

const mockRows = []; // MobileCode_ProjectResource rows
const mockDesigns = []; // { ScreenName, DesignJson }
jest.mock('../../src/shared/db/procedureClient', () => {
  const actual = jest.requireActual('../../src/shared/db/procedureClient');
  const values = (params) => Object.fromEntries(params.map((p) => [p.name, p.value]));
  const active = (v) => mockRows.filter((r) => r.ProjectID === v.ProjectID && r.IsActive);
  return {
    ...actual,
    executeProcedure: jest.fn(async (name, params) => {
      const v = values(params);
      if (name === 'MobileCode_ProjectResource_List_sp') return { recordsets: [active(v)] };
      if (name === 'MobileCode_Project_GetExportDatasp') return { recordsets: [[{}], mockDesigns] };
      return { recordsets: [[]], rowsAffected: [0] };
    }),
    executeProcedureSingle: jest.fn(async (name, params) => {
      const v = values(params);
      if (name === 'MobileCode_Access_Project_sp') return { Allowed: v.UserID === 10 && v.ProjectID === 7 };
      if (name === 'MobileCode_ProjectResourceSettings_Get_sp') return { ResourcePath: 'project-7' };
      if (name === 'MobileCode_ProjectResource_Get_sp') return active(v).find((r) => r.ResourceID === v.ResourceID) || null;
      if (name === 'MobileCode_ProjectResource_Add_sp') {
        if (active(v).some((r) => r.ResourceKey === v.ResourceKey)) throw Object.assign(new Error('An asset with this name already exists. Use another name, or Replace the existing one.'), { number: 50409 });
        const row = { ResourceID: mockRows.length + 1, ProjectID: v.ProjectID, ResourceName: v.ResourceName, ResourceKey: v.ResourceKey, Category: v.Category, FileName: v.FileName, ContentType: v.ContentType, FileSize: v.FileSize, Width: v.Width, Height: v.Height, IsActive: true };
        mockRows.push(row);
        return { ResourceID: row.ResourceID };
      }
      if (name === 'MobileCode_ProjectResource_Replace_sp') {
        const row = active(v).find((r) => r.ResourceID === v.ResourceID);
        const old = row.FileName;
        Object.assign(row, { FileName: v.FileName, ContentType: v.ContentType, FileSize: v.FileSize, Width: v.Width, Height: v.Height, ResourceKey: row.ResourceKey || v.ResourceKey });
        return { OldFileName: old };
      }
      if (name === 'MobileCode_ProjectResource_Remove_sp') {
        const row = active(v).find((r) => r.ResourceID === v.ResourceID);
        if (row) row.IsActive = false;
        return { Affected: row ? 1 : 0 };
      }
      return null;
    }),
  };
});

const express = require('express');
const request = require('supertest');
const sharp = require('sharp');
const { processAsset } = require('../../src/features/projects/assetProcessor');
const { authenticate, signToken } = require('../../src/shared/security/authenticate');
const { errorHandler } = require('../../src/shared/errors/errorHandler');

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use('/api/projects/:projectId/resources', authenticate, require('../../src/features/projects/projectResourceRoutes'));
app.use(errorHandler);
const pm = `Bearer ${signToken({ userId: 10, userName: 'pm', displayName: 'PM', role: 'Project Manager' })}`;
const dev = `Bearer ${signToken({ userId: 10, userName: 'dev', displayName: 'Dev', role: 'Developer' })}`;

const png = (w, h, color = { r: 30, g: 60, b: 120, alpha: 1 }) => sharp({ create: { width: w, height: h, channels: 4, background: color } }).png().toBuffer();
const jpgWithGps = (w, h) =>
  sharp({ create: { width: w, height: h, channels: 3, background: { r: 200, g: 100, b: 50 } } })
    .jpeg()
    .withExif({ IFD0: { Make: 'PhoneCam' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '13/1 4/1 0/1' } })
    .toBuffer();
const meta = (buf) => sharp(buf).metadata();

describe('conversion', () => {
  test('icons: always 192 x 192 WebP, transparent padding for non-square pictures', async () => {
    const out = await processAsset(await png(400, 200), 'icon');
    expect(out).toMatchObject({ width: 192, height: 192, contentType: 'image/webp' });
    const m = await meta(out.data);
    expect(m).toMatchObject({ format: 'webp', width: 192, height: 192, hasAlpha: true });
    const small = await processAsset(await png(100, 100), 'icon');
    expect([small.width, small.height]).toEqual([192, 192]);
  });

  test('too small icon, wrong content, too big file are refused', async () => {
    await expect(processAsset(await png(64, 64), 'icon')).rejects.toThrow('An icon must be at least 96 x 96 pixels (this one is 64 x 64).');
    await expect(processAsset(Buffer.from('GIF89a not really an image'), 'image')).rejects.toThrow('This is not a picture the Studio can read. Upload a PNG, JPG or WebP.');
    await expect(processAsset(Buffer.alloc(6 * 1024 * 1024, 1), 'image')).rejects.toThrow('The picture must be 5 MB or smaller.');
    await expect(processAsset(await png(10, 10), 'poster')).rejects.toThrow(/Choose a category/);
  });

  test('photos: JPEG to WebP, made smaller, never larger, camera and GPS data removed', async () => {
    const big = await processAsset(await jpgWithGps(3000, 2000), 'image');
    expect([big.width, big.height]).toEqual([1280, 853]);
    const m = await meta(big.data);
    expect(m.format).toBe('webp');
    expect(m.exif).toBeUndefined();
    const small = await processAsset(await jpgWithGps(400, 300), 'background');
    expect([small.width, small.height]).toEqual([400, 300]);
    const logo = await processAsset(await png(2000, 500), 'logo');
    expect([logo.width, logo.height]).toEqual([512, 128]);
  });
});

describe('routes', () => {
  const upload = async (name, category, buf, auth = pm) => request(app).post('/api/projects/7/resources').set('Authorization', auth).send({ name, category, data: buf.toString('base64') });

  test('upload: converted and given a key; the same name twice is refused; developers cannot upload', async () => {
    const res = await upload('Home Icon', 'icon', await png(300, 300));
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ key: 'home_icon', width: 192, height: 192 });
    expect(mockRows[0]).toMatchObject({ ResourceKey: 'home_icon', ContentType: 'image/webp', FileName: expect.stringMatching(/\.webp$/) });
    expect(fs.existsSync(path.join(ROOT, 'project-7', mockRows[0].FileName))).toBe(true);
    expect((await upload('home icon', 'icon', await png(300, 300))).status).toBe(409);
    expect((await upload('Banner', 'image', await png(300, 300), dev)).status).toBe(403);
    expect((await upload('123', 'image', await png(300, 300))).body.error.message).toMatch(/starts with a letter/);
  });

  test('list shows the screens using each asset; an asset in use cannot be removed', async () => {
    mockDesigns.push({ ScreenName: 'Home', DesignJson: JSON.stringify({ screen: {}, components: [{ id: 'cmp_00000001', type: 'Image', props: { source: 'resource:home_icon' } }] }) });
    const list = await request(app).get('/api/projects/7/resources').set('Authorization', dev);
    expect(list.body.items[0]).toMatchObject({ ResourceKey: 'home_icon', usedBy: ['Home'], converted: true });
    expect(list.body.rules.icon).toMatchObject({ width: 192, height: 192 });
    const del = await request(app).delete(`/api/projects/7/resources/${mockRows[0].ResourceID}`).set('Authorization', pm);
    expect(del.status).toBe(409);
    expect(del.body.error.message).toBe('"Home Icon" is used by Home. Change those screens first, or Replace the picture.');
  });

  test('replace keeps the key and removes the old file', async () => {
    const before = mockRows[0].FileName;
    const res = await request(app).put(`/api/projects/7/resources/${mockRows[0].ResourceID}`).set('Authorization', pm).send({ data: (await png(500, 250)).toString('base64') });
    expect(res.status).toBe(200);
    expect(mockRows[0]).toMatchObject({ ResourceKey: 'home_icon', Width: 192, Height: 192 });
    expect(mockRows[0].FileName).not.toBe(before);
    expect(fs.existsSync(path.join(ROOT, 'project-7', before))).toBe(false);
  });

  test('older uploads (kept as uploaded, no key) are converted', async () => {
    const dir = path.join(ROOT, 'project-7');
    fs.writeFileSync(path.join(dir, 'old.jpg'), await jpgWithGps(2400, 1200));
    mockRows.push({ ResourceID: 50, ProjectID: 7, ResourceName: 'Site Photo', ResourceKey: null, Category: 'image', FileName: 'old.jpg', ContentType: 'image/jpeg', FileSize: 1, IsActive: true });
    mockRows.push({ ResourceID: 51, ProjectID: 7, ResourceName: 'Lost', ResourceKey: null, Category: 'logo', FileName: 'gone.png', ContentType: 'image/png', FileSize: 1, IsActive: true });
    const res = await request(app).post('/api/projects/7/resources/convert').set('Authorization', pm);
    expect(res.body.converted).toEqual([{ id: 50, name: 'Site Photo', key: 'site_photo' }]);
    expect(res.body.failed).toEqual([{ id: 51, name: 'Lost', reason: 'The file is missing on the server.' }]);
    expect(mockRows.find((r) => r.ResourceID === 50)).toMatchObject({ ContentType: 'image/webp', Width: 1280, Height: 640, ResourceKey: 'site_photo' });
    expect(fs.existsSync(path.join(dir, 'old.jpg'))).toBe(false);
  });

  test('unused assets can be removed', async () => {
    const res = await request(app).delete('/api/projects/7/resources/50').set('Authorization', pm);
    expect(res.status).toBe(204);
  });
});
