'use strict';

/**
 * Plugins (Data > Plugins): the fixed catalogue merged with the project's rows; only the Project Manager turns a
 * plugin on or off; only the plugin's own settings are saved; a plugin used by a screen cannot be turned off.
 */
process.env.JWT_SECRET = 'unit-test-secret-value-at-least-32-characters';

const mockRows = []; // MobileCode_ProjectPlugin rows
const mockDesigns = []; // { ScreenName, DesignJson }
const mockCalls = [];

jest.mock('../../src/shared/db/procedureClient', () => {
  const actual = jest.requireActual('../../src/shared/db/procedureClient');
  const values = (params) => Object.fromEntries(params.map((p) => [p.name, p.value]));
  return {
    ...actual,
    executeProcedure: jest.fn(async (name, params) => {
      const v = values(params);
      mockCalls.push({ name, v });
      if (name === 'MobileCode_Project_GetExportDatasp') return { recordsets: [[{}], mockDesigns] };
      if (name === 'MobileCode_ProjectPlugin_Save_sp') {
        const row = mockRows.find((r) => r.PluginKey === v.PluginKey);
        if (row) Object.assign(row, { IsEnabled: v.IsEnabled, SettingsJson: v.SettingsJson });
        else mockRows.push({ PluginKey: v.PluginKey, IsEnabled: v.IsEnabled, SettingsJson: v.SettingsJson, UpdatedAtUtc: new Date(), UpdatedByName: 'pm' });
      }
      if (name === 'MobileCode_ProjectPlugin_List_sp' || name === 'MobileCode_ProjectPlugin_Save_sp') return { recordsets: [mockRows] };
      return { recordsets: [[]], rowsAffected: [0] };
    }),
    executeProcedureSingle: jest.fn(async (name, params) => (name === 'MobileCode_Access_Project_sp' ? { Allowed: values(params).ProjectID === 7 } : null)),
  };
});

const express = require('express');
const request = require('supertest');
const { authenticate, signToken } = require('../../src/shared/security/authenticate');
const { errorHandler } = require('../../src/shared/errors/errorHandler');

const app = express();
app.use(express.json());
app.use('/api/projects/:projectId/plugins', authenticate, require('../../src/features/projects/projectPluginRoutes'));
app.use(errorHandler);
const pm = `Bearer ${signToken({ userId: 10, userName: 'pm', displayName: 'PM', role: 'Project Manager' })}`;
const dev = `Bearer ${signToken({ userId: 11, userName: 'dev', displayName: 'Dev', role: 'Developer' })}`;
const stepDesign = JSON.stringify({ workflows: [{ id: 'wf_a', nodes: [{ id: 'n1', action: 'CallPlugin', args: { plugin: 'imagePicker', method: 'takePhoto' } }] }] });

beforeEach(() => {
  mockRows.splice(0);
  mockDesigns.splice(0);
  mockCalls.splice(0);
});

test('lists the catalogue: off by default, with methods, packages and permission fields', async () => {
  const res = await request(app).get('/api/projects/7/plugins').set('Authorization', dev);
  expect(res.status).toBe(200);
  const p = res.body.items.find((x) => x.key === 'imagePicker');
  expect(p).toMatchObject({ label: 'Image Picker', enabled: false, settings: {}, usedBy: [] });
  expect(p.methods.map((m) => m.key)).toEqual(['takePhoto', 'pickImage']);
  expect(p.packages['expo-image-picker']).toBe('~58.0.10');
  expect(p.settingFields.map((f) => f.key)).toEqual(['cameraPermission', 'photosPermission']);
});

test('the Project Manager turns a plugin on; only its own settings are saved', async () => {
  expect((await request(app).put('/api/projects/7/plugins/imagePicker').set('Authorization', dev).send({ enabled: true })).status).toBe(403);
  const res = await request(app)
    .put('/api/projects/7/plugins/imagePicker')
    .set('Authorization', pm)
    .send({ enabled: true, settings: { cameraPermission: '  Allow BuildMate to photograph invoices. ', script: 'x', photosPermission: '' } });
  expect(res.status).toBe(200);
  expect(res.body.items.find((x) => x.key === 'imagePicker')).toMatchObject({ enabled: true, settings: { cameraPermission: 'Allow BuildMate to photograph invoices.' } });
  const save = mockCalls.find((c) => c.name === 'MobileCode_ProjectPlugin_Save_sp').v;
  expect(save).toMatchObject({ ProjectID: 7, PluginKey: 'imagePicker', IsEnabled: true, SettingsJson: '{"cameraPermission":"Allow BuildMate to photograph invoices."}', UpdatedBy: 10 });
});

test('unknown plugin, bad text, or turning off a plugin a screen calls is refused', async () => {
  expect((await request(app).put('/api/projects/7/plugins/flashlight').set('Authorization', pm).send({ enabled: true })).status).toBe(400);
  const bad = await request(app).put('/api/projects/7/plugins/imagePicker').set('Authorization', pm).send({ enabled: true, settings: { cameraPermission: '<script>' } });
  expect([bad.status, bad.body.error.message]).toEqual([400, 'Camera permission message: < > { } are not allowed.']);
  mockRows.push({ PluginKey: 'imagePicker', IsEnabled: true, SettingsJson: null });
  mockDesigns.push({ ScreenName: 'Invoice', DesignJson: stepDesign });
  const list = await request(app).get('/api/projects/7/plugins').set('Authorization', pm);
  expect(list.body.items[0].usedBy).toEqual([{ screen: 'Invoice', method: 'takePhoto' }]);
  const off = await request(app).put('/api/projects/7/plugins/imagePicker').set('Authorization', pm).send({ enabled: false });
  expect([off.status, off.body.message]).toEqual([409, 'Image Picker is used by Invoice. Remove those steps first.']);
});
