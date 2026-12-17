'use strict';

/**
 * AI Settings and AI App Designer read and write the AI configuration only through
 * MobileCode_AIConfig_Get_sp / MobileCode_AIConfig_Save_sp (no inline SQL), and the API key is stored encrypted.
 */
process.env.AI_CONFIG_ENCRYPTION_KEY = 'b'.repeat(64);

const express = require('express');
const request = require('supertest');
const { setProcedureExecutor } = require('../../src/shared/db/procedureClient');

const calls = [];
let row = null;
setProcedureExecutor(async (name, params) => {
  const p = Object.fromEntries(params.map((x) => [x.name, x.value]));
  calls.push({ name, p });
  if (name === 'MobileCode_AIConfig_Get_sp') return { recordsets: [row ? [row] : []] };
  if (name === 'MobileCode_AIConfig_Save_sp') {
    row = {
      Enabled: p.Enabled,
      Provider: p.Provider,
      ModelName: p.ModelName,
      TimeoutMs: p.TimeoutMs,
      EncryptedApiKey: p.EncryptedApiKey ?? row?.EncryptedApiKey ?? null,
      UpdatedAt: new Date('2026-10-29T00:00:00Z'),
    };
    return { recordsets: [[row]] };
  }
  if (name === 'MobileCode_Access_Project_sp') return { recordsets: [[{ Allowed: true }]] };
  throw new Error(`Unexpected procedure ${name}`);
});

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  req.user = { userId: 10, userName: 'pm', role: 'Project Manager' };
  next();
});
app.use('/settings', require('../../src/features/aiSettings/aiSettingsRoutes'));
app.use('/designer', require('../../src/features/aiDesigner/aiDesignerRoutes'));
app.use((err, req, res, _next) => res.status(500).json({ message: err.message }));

const save = (body) => request(app).put('/settings').send({ enabled: false, provider: 'openai', model: 'gpt-4.1-mini', timeoutMs: 30000, ...body });

beforeEach(() => {
  calls.length = 0;
});

describe('AI configuration through stored procedures', () => {
  test('reading with nothing saved returns defaults and calls only the Get procedure', async () => {
    const res = await request(app).get('/settings');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ enabled: false, provider: 'openai', hasKey: false });
    expect(calls.map((c) => c.name)).toEqual(['MobileCode_AIConfig_Get_sp']);
  });

  test('enabling without a key is refused before anything is saved', async () => {
    const res = await save({ enabled: true });
    expect(res.status).toBe(400);
    expect(calls.map((c) => c.name)).toEqual(['MobileCode_AIConfig_Get_sp']);
  });

  test('a new key is saved encrypted, never in plain text, and is not returned', async () => {
    const res = await save({ enabled: true, apiKey: 'sk-test-1234567890' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ enabled: true, model: 'gpt-4.1-mini', hasKey: true });
    expect(JSON.stringify(res.body)).not.toMatch(/sk-test/);
    const saved = calls.find((c) => c.name === 'MobileCode_AIConfig_Save_sp');
    expect(saved.p.EncryptedApiKey).toEqual(expect.any(String));
    expect(saved.p.EncryptedApiKey).not.toContain('sk-test');
  });

  test('saving without a key keeps the saved key (NULL to the procedure)', async () => {
    const before = row.EncryptedApiKey;
    const res = await save({ enabled: true, model: 'gpt-4.1' });
    expect(res.status).toBe(200);
    expect(calls.find((c) => c.name === 'MobileCode_AIConfig_Save_sp').p.EncryptedApiKey).toBeNull();
    expect(row.EncryptedApiKey).toBe(before);
    expect(res.body).toMatchObject({ model: 'gpt-4.1', hasKey: true });
  });

  test('AI App Designer reads the configuration through the Get procedure', async () => {
    await save({ enabled: false });
    calls.length = 0;
    const res = await request(app).post('/designer/projects/7/generate').send({ prompt: 'A login screen', mockOnly: true });
    expect(res.status).toBe(409);
    expect(calls.map((c) => c.name)).toEqual(['MobileCode_Access_Project_sp', 'MobileCode_AIConfig_Get_sp']);
  });
});
