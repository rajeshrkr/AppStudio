'use strict';

/** POST /development-status/:projectId/complete-application calls the one procedure with the signed-in user (never body values). */
jest.mock('../../src/shared/db/procedureClient', () => {
  const actual = jest.requireActual('../../src/shared/db/procedureClient');
  return { ...actual, executeProcedure: jest.fn() };
});
jest.mock('../../src/shared/security/projectAccess', () => ({
  ...jest.requireActual('../../src/shared/security/projectAccess'),
  checkProject: jest.fn(async () => true),
}));

const express = require('express');
const request = require('supertest');
const { executeProcedure } = require('../../src/shared/db/procedureClient');
const router = require('../../src/features/developmentStatus/developmentStatusRoutes');

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  req.user = { userId: 7, role: 'Project Manager' };
  next();
});
app.use('/development-status', router);
app.use((err, req, res, next) => res.status(500).json({ error: { message: err.message } })); // eslint-disable-line no-unused-vars

beforeEach(() => executeProcedure.mockReset());

test('completes through MobileCode_Project_CompleteApplication_sp with the session user and role', async () => {
  executeProcedure.mockResolvedValue({ recordsets: [[{ StatusCode: 'APPLICATION_COMPLETED', Revision: 4, ScreensCompleted: 3, TestsRecorded: 2 }]] });
  const res = await request(app).post('/development-status/5/complete-application').send({ expectedRevision: 3, remarks: 'UAT signed off', userId: 1, role: 'Admin' });
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ StatusCode: 'APPLICATION_COMPLETED', Revision: 4, ScreensCompleted: 3, TestsRecorded: 2 });
  const [name, params] = executeProcedure.mock.calls[0];
  expect(name).toBe('MobileCode_Project_CompleteApplication_sp');
  const byName = Object.fromEntries(params.map((p) => [p.name, p.value]));
  expect(byName).toMatchObject({ ProjectID: 5, ExpectedRevision: 3, Remarks: 'UAT signed off', UserID: 7, RoleName: 'Project Manager' });
});

test.each([
  [{ remarks: 'ok' }],
  [{ expectedRevision: 1, remarks: '   ' }],
  [{ expectedRevision: -1, remarks: 'ok' }],
  [{ expectedRevision: 1, remarks: 'x'.repeat(1001) }],
])('refuses %j without calling the database', async (body) => {
  const res = await request(app).post('/development-status/5/complete-application').send(body);
  expect(res.status).toBe(400);
  expect(executeProcedure).not.toHaveBeenCalled();
});
