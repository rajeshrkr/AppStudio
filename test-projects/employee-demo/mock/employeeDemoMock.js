'use strict';
/**
 * In-memory mock of the Employee Demo stored procedures (same rules and messages as
 * sql/02_EmployeeDemo_StoredProcedures.sql). Used to run the demo without SQL Server.
 * Returns the same shape as the Studio SQL test runner: { durationMs, resultSets: [{ rowCount, columns, rows }] }.
 * Like the real test runner (rollback transaction), saves are NOT kept between calls.
 */
const crypto = require('crypto');

const hash = (salt, password) =>
  crypto
    .createHash('sha256')
    .update(salt + password, 'utf16le')
    .digest('hex');
const user = (code, name, password, active) => {
  const salt = crypto.randomUUID().toUpperCase();
  return { UserCode: code, DisplayName: name, Salt: salt, Hash: hash(salt, password), IsActive: active };
};

const state = {
  users: [
    user('admin', 'Demo Administrator', 'Admin@123', true),
    user('test', 'Test User', 'Test@123', true),
    user('blocked', 'Blocked User', 'Blocked@123', false),
  ],
  departments: [
    { DepartmentID: 1, DepartmentName: 'Finance', IsActive: true, SortOrder: 1 },
    { DepartmentID: 2, DepartmentName: 'Human Resources', IsActive: true, SortOrder: 2 },
    { DepartmentID: 3, DepartmentName: 'Information Technology', IsActive: true, SortOrder: 3 },
    { DepartmentID: 4, DepartmentName: 'Sales', IsActive: true, SortOrder: 4 },
    { DepartmentID: 5, DepartmentName: 'Operations', IsActive: true, SortOrder: 5 },
    { DepartmentID: 6, DepartmentName: 'Legacy Projects', IsActive: false, SortOrder: 9 },
  ],
  employees: [{ EmployeeID: 101, EmployeeName: 'Ravi Kumar', Salary: 65000, DepartmentID: 3 }],
  nextEmployeeId: 102,
};

const set = (rows) => ({ rowCount: rows.length, columns: Object.keys(rows[0] || {}), rows });
const trim = (v) => (v === null || v === undefined ? '' : String(v).trim());

const procedures = {
  MobileCodeSample_EmpUser_Login_sp({ UserId, Password }) {
    const fail = (MsgDesc, MsgCode = 1) => [[{ MsgCode, MsgDesc, UserId: null, DisplayName: null }]];
    const id = trim(UserId);
    if (!id || !Password) return fail('Enter your user ID and password.');
    const u = state.users.find((x) => x.UserCode === id);
    if (!u || u.Hash !== hash(u.Salt, String(Password))) return fail('Invalid user ID or password.');
    if (!u.IsActive) return fail('Your account is disabled. Contact the administrator.');
    return [[{ MsgCode: 0, MsgDesc: `Welcome, ${u.DisplayName}.`, UserId: id, DisplayName: u.DisplayName }]];
  },
  MobileCodeSample_Department_List_sp() {
    return [
      state.departments
        .filter((d) => d.IsActive)
        .sort((a, b) => a.SortOrder - b.SortOrder)
        .map(({ DepartmentID, DepartmentName }) => ({ DepartmentID, DepartmentName })),
    ];
  },
  MobileCodeSample_Employee_Save_sp({ EmployeeName, Salary, DepartmentID }) {
    const fail = (MsgDesc) => [[{ MsgCode: 1, MsgDesc, EmployeeID: null }]];
    const name = trim(EmployeeName);
    const salaryText = trim(Salary);
    if (!name) return fail('Employee name is required.');
    if (name.length < 2) return fail('Employee name needs at least 2 characters.');
    if (/[0-9]/.test(name)) return fail('Employee name cannot contain digits.');
    if (!salaryText) return fail('Salary is required.');
    const salary = Number(salaryText);
    if (!Number.isFinite(salary)) return fail('Salary must be a number, for example 45000.');
    if (salary <= 0 || salary > 10000000) return fail('Salary must be between 1 and 10,000,000.');
    if (DepartmentID === null || DepartmentID === undefined || DepartmentID === '') return fail('Select a department.');
    const dept = state.departments.find((d) => d.DepartmentID === Number(DepartmentID) && d.IsActive);
    if (!dept) return fail('The selected department is not available. Reload the screen and choose again.');
    if (state.employees.some((e) => e.EmployeeName === name && e.DepartmentID === dept.DepartmentID))
      return fail(`An employee named "${name}" already exists in ${dept.DepartmentName}.`);
    // Rolled back like the Studio test runner: report the ID it would get, keep nothing.
    const id = state.nextEmployeeId;
    return [[{ MsgCode: 0, MsgDesc: `Employee "${name}" saved in ${dept.DepartmentName} (ID ${id}).`, EmployeeID: id }]];
  },
};

/** Parameters of the mocked procedures, as sys.parameters describes them (same as the SQL script). */
const PARAMETERS = {
  MobileCodeSample_EmpUser_Login_sp: [
    { name: 'UserId', type: 'nvarchar', maxLength: 50, precision: 0, scale: 0, isOutput: false },
    { name: 'Password', type: 'nvarchar', maxLength: 100, precision: 0, scale: 0, isOutput: false },
  ],
  MobileCodeSample_Department_List_sp: [],
  MobileCodeSample_Employee_Save_sp: [
    { name: 'EmployeeName', type: 'nvarchar', maxLength: 100, precision: 0, scale: 0, isOutput: false },
    { name: 'Salary', type: 'nvarchar', maxLength: 30, precision: 0, scale: 0, isOutput: false },
    { name: 'DepartmentID', type: 'int', maxLength: 4, precision: 10, scale: 0, isOutput: false },
    { name: 'UserId', type: 'nvarchar', maxLength: 50, precision: 0, scale: 0, isOutput: false },
  ],
};

/** Names of the mocked procedures (schema dbo). */
const PROCEDURES = Object.keys(procedures);

/** Runs a mocked procedure. inputs: { ParamName: value } (no @). */
function execute(procedureName, inputs = {}) {
  const fn = procedures[procedureName];
  if (!fn) throw new Error(`Procedure ${procedureName} is not part of the Employee Demo mock.`);
  const start = Date.now();
  const recordsets = fn(inputs);
  return { durationMs: Date.now() - start, resultSets: recordsets.map(set), truncated: false, warning: 'Mock data (Employee Demo). Nothing is saved.' };
}

module.exports = { execute, PROCEDURES, PARAMETERS, state };
