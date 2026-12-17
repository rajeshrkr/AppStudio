'use strict';

/** GET /roles/developers: Project Managers pick developers by name; only active Developers, id and names only. */
const express = require('express');
const request = require('supertest');
const { setProcedureExecutor } = require('../../src/shared/db/procedureClient');

setProcedureExecutor(async (name) => {
  if (name === 'MobileCode_User_List_sp')
    return {
      recordsets: [
        [
          { UserID: 1, UserName: 'dev1', DisplayName: 'Dev One', RoleName: 'Developer', IsActive: true, PasswordHash: 'x' },
          { UserID: 2, UserName: 'dev2', DisplayName: 'Dev Two', RoleName: 'Developer', IsActive: false },
          { UserID: 3, UserName: 'pm', DisplayName: 'PM', RoleName: 'Project Manager', IsActive: true },
          { UserID: 4, UserName: 'admin', DisplayName: 'Admin', RoleName: 'Admin', IsActive: 1 },
        ],
      ],
    };
  throw new Error(`Unexpected procedure ${name}`);
});

const appFor = (role) => {
  const app = express();
  app.use((req, res, next) => {
    req.user = { userId: 9, userName: 'u', role };
    next();
  });
  app.use('/roles', require('../../src/features/roles/roleRoutes'));
  app.use((err, req, res, _next) => res.status(err.status || err.statusCode || 500).json({ message: err.message }));
  return app;
};

describe('GET /roles/developers', () => {
  test('a Project Manager gets active developers with id and names only', async () => {
    const res = await request(appFor('Project Manager')).get('/roles/developers');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [{ UserID: 1, UserName: 'dev1', DisplayName: 'Dev One' }] });
  });
  test('Developers and Admins are refused (Admin uses /roles/users)', async () => {
    expect((await request(appFor('Developer')).get('/roles/developers')).status).toBe(403);
    expect((await request(appFor('Admin')).get('/roles/developers')).status).toBe(403);
  });
});
