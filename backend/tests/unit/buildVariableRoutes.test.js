'use strict';

/** Build variables (Increment 98): names only in lists, values stored encrypted, reserved / bad names refused. */
const express = require('express');
const request = require('supertest');

process.env.RNLCS_DATASOURCE_ENCRYPTION_KEY = 'b'.repeat(40);
const { setProcedureExecutor } = require('../../src/shared/db/procedureClient');
const { errorHandler } = require('../../src/shared/errors/errorHandler');
const { decrypt } = require('../../src/features/apiEndpoints/apiCredentialService');

let calls;
const app = express();
app.use(express.json());
app.use((req, res, next) => {
  req.user = { userId: 7, role: 'Project Manager', userName: 'priya' };
  next();
});
app.use('/api/build-variables/:kind/:id', require('../../src/features/expo/buildVariableRoutes'));
app.use(errorHandler);

beforeEach(() => {
  calls = [];
  setProcedureExecutor(async (name, params) => {
    const p = Object.fromEntries(params.map((x) => [x.name, x.value]));
    calls.push({ name, p });
    if (name === 'MobileCode_BuildVariable_List_sp') return { recordsets: [[{ VarName: 'EXPO_PUBLIC_API_AUTH_TOKEN', UpdatedAt: '2026-11-21T05:00:00Z', UpdatedByName: 'priya' }]] };
    if (name === 'MobileCode_BuildVariable_Save_sp') return { recordsets: [[{ Saved: true }]] };
    if (name === 'MobileCode_BuildVariable_Delete_sp') return { recordsets: [[{ Deleted: 1 }]] };
    throw new Error(name);
  });
});

test('save: stored encrypted for the external app; the value never comes back', async () => {
  const res = await request(app).put('/api/build-variables/external-app/3/EXPO_PUBLIC_API_AUTH_TOKEN').send({ value: '  eyJabc.def  ' });
  expect(res.status).toBe(200);
  const save = calls[0].p;
  expect(save).toMatchObject({ ProjectID: null, ExternalAppID: 3, VarName: 'EXPO_PUBLIC_API_AUTH_TOKEN', UserID: 7, RoleName: 'Project Manager' });
  expect(save.ValueEncrypted).not.toContain('eyJabc');
  expect(decrypt(save.ValueEncrypted)).toBe('eyJabc.def');
  const list = await request(app).get('/api/build-variables/project/9');
  expect(calls[1].p).toMatchObject({ ProjectID: 9, ExternalAppID: null });
  expect(list.body.items).toEqual([{ VarName: 'EXPO_PUBLIC_API_AUTH_TOKEN', UpdatedAt: '2026-11-21T05:00:00Z', UpdatedByName: 'priya' }]);
  expect((await request(app).delete('/api/build-variables/project/9/EXPO_PUBLIC_API_AUTH_TOKEN')).body).toEqual({ deleted: 1 });
});

test('names: capitals, digits and _ only; Studio / Expo names refused; one-line values; unknown owner', async () => {
  for (const bad of ['expo_public_x', 'X-Y', '1ABC']) expect((await request(app).put(`/api/build-variables/project/9/${bad}`).send({ value: 'v' })).status).toBe(400);
  for (const reserved of ['EXPO_TOKEN', 'EAS_PROJECT_ROOT', 'EXPO_PUBLIC_APP_ENV', 'NODE_OPTIONS']) {
    const r = await request(app).put(`/api/build-variables/project/9/${reserved}`).send({ value: 'v' });
    expect(r.status).toBe(400);
    expect(r.body.error.message).toContain('cannot be a build variable');
  }
  expect((await request(app).put('/api/build-variables/project/9/MY_KEY').send({ value: 'a\nb' })).status).toBe(400);
  expect((await request(app).put('/api/build-variables/project/9/MY_KEY').send({ value: '' })).status).toBe(400);
  expect((await request(app).get('/api/build-variables/user/9')).status).toBe(404);
  expect(calls).toEqual([]);
});
