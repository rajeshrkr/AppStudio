'use strict';

/**
 * Clear error messages for everyone; procedure, table, column and SQL error number for Admin only.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const LOG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rnlcs-errors-'));
process.env.RNLCS_LOG_DIR = LOG_DIR;

const { explainError, technicalFor, redact } = require('../../src/shared/errors/errorDetails');
const { errorHandler } = require('../../src/shared/errors/errorHandler');
const { AppError } = require('../../src/shared/errors/AppError');
const fileMonitor = require('../../src/shared/logging/fileMonitor');
const { requestLogger } = require('../../src/shared/middleware/requestLogger');

const sqlError = (number, message, extra = {}) => Object.assign(new Error(message), { name: 'RequestError', code: 'EREQUEST', number, state: 1, class: 16, lineNumber: 7, ...extra });

function respond(err, role) {
  const req = { correlationId: 'corr-1', method: 'POST', originalUrl: '/api/development-status/2/status', user: role ? { userId: 1, role } : undefined };
  const res = {
    locals: {},
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  errorHandler(err, req, res, () => {});
  return res;
}

describe('explainError', () => {
  test('a Studio procedure THROW 51xxx is a clear message with a fitting status (was a blind 500)', () => {
    const e = explainError(sqlError(51021, 'The status moves one step at a time. Current status: Not started; selected: Completed.', { procedureName: 'MobileCode_DevelopmentStatus_Update_sp' }));
    expect(e).toMatchObject({ statusCode: 400, code: 'VALIDATION_ERROR', message: expect.stringContaining('one step at a time') });
    expect(e.technical).toMatchObject({ procedure: 'MobileCode_DevelopmentStatus_Update_sp', sqlNumber: 51021, sqlLine: 7 });
    expect(explainError(sqlError(51013, 'Only the Project Manager can change the project status.')).statusCode).toBe(403);
    expect(explainError(sqlError(51020, 'The status was changed by another user. Reload the page and try again.')).statusCode).toBe(409);
    expect(explainError(sqlError(51016, 'The screen was not found in this project.')).statusCode).toBe(404);
  });

  test('a THROW text naming internal objects is replaced for users; plain words like "update" are fine', () => {
    expect(explainError(sqlError(50400, 'Bad row in MobileCode_Screen')).message).not.toContain('MobileCode_');
    expect(explainError(sqlError(50400, 'Only the Project Manager can update the status.')).message).toBe('Only the Project Manager can update the status.');
    expect(explainError(sqlError(50400, 'UPDATE dbo.X failed')).message).not.toContain('dbo');
  });

  test('common SQL errors get clear messages; table, column and constraint go to technical', () => {
    const nul = explainError(sqlError(515, "Cannot insert the value NULL into column 'Remarks', table 'RNLCS.dbo.MobileCode_DevelopmentStatusHistory'; column does not allow nulls. INSERT fails."));
    expect(nul).toMatchObject({ statusCode: 400, code: 'REQUIRED_VALUE_MISSING' });
    expect(nul.message).not.toMatch(/Remarks|MobileCode/);
    expect(nul.technical).toMatchObject({ column: 'Remarks', table: 'RNLCS.dbo.MobileCode_DevelopmentStatusHistory', sqlNumber: 515 });

    const dup = explainError(sqlError(2627, "Violation of UNIQUE KEY constraint 'UQ_MobileCode_Project_Name'. Cannot insert duplicate key in object 'dbo.MobileCode_Project'. The duplicate key value is (Food App)."));
    expect(dup).toMatchObject({ statusCode: 409, code: 'CONFLICT' });
    expect(dup.technical).toMatchObject({ constraint: 'UQ_MobileCode_Project_Name', table: 'dbo.MobileCode_Project', duplicateValue: 'Food App' });

    expect(explainError(sqlError(547, 'The DELETE statement conflicted with the REFERENCE constraint "FK_X".')).message).toContain('used by other records');
    expect(explainError(sqlError(547, 'The INSERT statement conflicted with the FOREIGN KEY constraint "FK_X".')).message).toContain('does not exist any more');
    expect(explainError(sqlError(2812, "Could not find stored procedure 'MobileCode_New_sp'.")).technical.procedure).toBe('MobileCode_New_sp');
    expect(explainError(sqlError(2812, "Could not find stored procedure 'MobileCode_New_sp'.")).code).toBe('DATABASE_OBJECT_MISSING');
    expect(explainError(sqlError(8152, 'String or binary data would be truncated.')).code).toBe('VALUE_TOO_LONG');
    expect(explainError(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' })).statusCode).toBe(504);
  });

  test('a THROW hidden behind "statement terminated" is found in precedingErrors', () => {
    const err = sqlError(3621, 'The statement has been terminated.', { precedingErrors: [sqlError(51010, 'Enter remarks for the status change.')] });
    expect(explainError(err)).toMatchObject({ statusCode: 400, message: 'Enter remarks for the status change.' });
  });

  test('a business procedure of the app database: its THROW text is shown unchanged', () => {
    const e = explainError(sqlError(50001, 'Visitor pass VP-12 is already checked in at Gate 2.'), { source: 'Project database', procedure: 'dbo.GateIn_sp', userThrow: 'project' });
    expect(e).toMatchObject({ statusCode: 409, message: 'Visitor pass VP-12 is already checked in at Gate 2.' });
    expect(e.technical).toMatchObject({ source: 'Project database', procedure: 'dbo.GateIn_sp' });
  });

  test('code errors: a clear message, the exception for Admin; secrets are masked', () => {
    const e = explainError(new TypeError("Cannot read properties of undefined (reading 'StatusCode')"));
    expect(e).toMatchObject({ statusCode: 500, code: 'INTERNAL_ERROR' });
    expect(e.message).toContain('reference');
    expect(e.technical).toMatchObject({ exceptionType: 'TypeError', originalMessage: expect.stringContaining('StatusCode') });
    expect(redact('Server=x;Password=Top$ecret;User=sa')).toBe('Server=x;Password=***;User=sa');
    expect(technicalFor(sqlError(18456, "Login failed for user 'sa'. password=abc")).originalMessage).toContain('password=***');
  });
});

describe('error responses by role', () => {
  const err = () => sqlError(51021, 'The status moves one step at a time.', { procedureName: 'MobileCode_DevelopmentStatus_Update_sp' });

  test('Admin gets the message plus procedure, SQL number and line', () => {
    const res = respond(err(), 'Admin');
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_ERROR', message: 'The status moves one step at a time.', correlationId: 'corr-1' });
    expect(res.body.error.technical).toMatchObject({ procedure: 'MobileCode_DevelopmentStatus_Update_sp', sqlNumber: 51021, sqlLine: 7 });
  });

  test('Project Manager and Developer get the same clear message without technical details', () => {
    for (const role of ['Project Manager', 'Developer', undefined]) {
      const res = respond(err(), role);
      expect(res.body.error.message).toBe('The status moves one step at a time.');
      expect(res.body.error.technical).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toContain('MobileCode_');
    }
  });

  test('an unknown SQL error: users get a clear message with the reference; Admin sees the SQL text', () => {
    const e = sqlError(8623, "The query processor ran out of internal resources. Object 'dbo.MobileCode_Screen'.", { procedureName: 'MobileCode_Screen_List_sp' });
    const user = respond(e, 'Developer');
    expect(user.statusCode).toBe(500);
    expect(user.body.error.message).toMatch(/reference below to the administrator/);
    expect(user.body.error.technical).toBeUndefined();
    const admin = respond(e, 'Admin');
    expect(admin.body.error.technical).toMatchObject({ procedure: 'MobileCode_Screen_List_sp', sqlNumber: 8623, originalMessage: expect.stringContaining('internal resources') });
  });

  test('AppErrors keep their message', () => {
    expect(respond(AppError.badRequest('Invalid project ID'), 'Developer').body.error.message).toBe('Invalid project ID');
  });
});

describe('monitor log', () => {
  test('stores code, message and technical details for errors; direct 4xx answers are recorded too', async () => {
    const finish = [];
    const makeRes = () => ({
      locals: {},
      statusCode: 200,
      on: (name, fn) => finish.push(fn),
      status(c) {
        this.statusCode = c;
        return this;
      },
      json(b) {
        this.body = b;
        return this;
      },
    });
    const req = { path: '/api/projects/9/screens', originalUrl: '/api/projects/9/screens', method: 'POST', correlationId: 'c-9', user: { userId: 3, role: 'Developer' } };
    const res = makeRes();
    requestLogger(req, res, () => {});
    errorHandler(sqlError(515, "Cannot insert the value NULL into column 'ScreenName', table 'dbo.MobileCode_Screen'.", { procedureName: 'MobileCode_Screen_Savesp' }), { ...req, originalUrl: req.path }, res, () => {});
    finish.splice(0).forEach((f) => f());

    const res2 = makeRes();
    requestLogger({ ...req, correlationId: 'c-10' }, res2, () => {});
    res2.status(400).json({ error: { message: 'Invalid screen ID' } });
    finish.splice(0).forEach((f) => f());

    const day = new Date().toISOString().slice(0, 10);
    const rows = fileMonitor.read({ kind: 'app', projectId: 9, date: day });
    const saved = rows.find((r) => r.correlationId === 'c-9');
    expect(saved).toMatchObject({ statusCode: 400, errorCode: 'REQUIRED_VALUE_MISSING', errorMessage: expect.stringContaining('required value') });
    expect(saved.technical).toMatchObject({ procedure: 'MobileCode_Screen_Savesp', column: 'ScreenName', table: 'dbo.MobileCode_Screen', sqlNumber: 515 });
    expect(rows.find((r) => r.correlationId === 'c-10')).toMatchObject({ errorCode: 'HTTP_400', errorMessage: 'Invalid screen ID' });
  });
});

afterAll(() => fs.rmSync(LOG_DIR, { recursive: true, force: true }));
