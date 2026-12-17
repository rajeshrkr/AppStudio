'use strict';

/**
 * Browser preview access: Project Managers and Developers assigned to the project may preview;
 * unassigned users and Admins may not. The assignment check is MobileCode_Access_Project_sp.
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'unit-test-secret-value-at-least-32-characters';

const mockAssigned = new Set(); // "userId:projectId"
jest.mock('../../src/shared/db/procedureClient', () => {
  const actual = jest.requireActual('../../src/shared/db/procedureClient');
  return {
    ...actual,
    executeProcedure: jest.fn(async () => ({ recordsets: [[]], rowsAffected: [0] })),
    executeProcedureSingle: jest.fn(async (name, params) => {
      if (name !== 'MobileCode_Access_Project_sp') return null;
      const v = Object.fromEntries(params.map((p) => [p.name, p.value]));
      return { Allowed: mockAssigned.has(`${v.UserID}:${v.ProjectID}`) };
    }),
  };
});
jest.mock('../../src/features/preview/previewService', () => ({
  getPreviewData: jest.fn(async (projectId) => ({ project: { projectId }, environments: {}, gatewayOperations: [], screens: [] })),
}));

const express = require('express');
const request = require('supertest');
const { authenticate, signToken } = require('../../src/shared/security/authenticate');
const projectRoutes = require('../../src/features/projects/projectRoutes');
const { errorHandler } = require('../../src/shared/errors/errorHandler');

const app = express();
app.use(express.json());
app.use('/api/projects', authenticate, projectRoutes);
app.use(errorHandler);

const token = (userId, role) => `Bearer ${signToken({ userId, userName: `u${userId}`, displayName: `U${userId}`, role })}`;
const preview = (auth, projectId = 7) => request(app).get(`/api/projects/${projectId}/preview`).set('Authorization', auth);

beforeAll(() => {
  mockAssigned.add('10:7'); // Project Manager on project 7
  mockAssigned.add('20:7'); // Developer on project 7
});

describe('Preview access', () => {
  test('an assigned Project Manager can preview', async () => {
    expect((await preview(token(10, 'Project Manager'))).status).toBe(200);
  });
  test('an assigned Developer can preview', async () => {
    const res = await preview(token(20, 'Developer'));
    expect(res.status).toBe(200);
    expect(res.body.project.projectId).toBe(7);
  });
  test('a Developer not assigned to the project cannot', async () => {
    expect((await preview(token(21, 'Developer'))).status).toBe(403);
    expect((await preview(token(20, 'Developer'), 8)).status).toBe(403);
  });
  test('Admin cannot (designs are previewed by the project team)', async () => {
    expect((await preview(token(1, 'Admin'))).status).toBe(403);
  });
  test('sign-in is required', async () => {
    expect((await request(app).get('/api/projects/7/preview')).status).toBe(401);
  });
});
