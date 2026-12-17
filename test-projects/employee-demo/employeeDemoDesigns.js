'use strict';
/**
 * Design JSON for the two Employee Demo screens, built the same way the Screen Designer saves them.
 *   connectionId : project SQL connection that holds the demo procedures
 *   masters      : { AdapterKey: ComponentID } of Published master components (from GET /api/components)
 *   schema       : schema of the procedures (default dbo)
 */
const LOGIN_SP = 'MobileCodeSample_EmpUser_Login_sp';
const DEPT_SP = 'MobileCodeSample_Department_List_sp';
const SAVE_SP = 'MobileCodeSample_Employee_Save_sp';
const PROCEDURES = [LOGIN_SP, DEPT_SP, SAVE_SP];

const MSG_CODE = '$.resultSets[0].rows[0].MsgCode';
const MSG_DESC = { type: 'response', path: '$.resultSets[0].rows[0].MsgDesc' };
const ERROR_TEXT = { type: 'formula', expr: 'error.message' };

function builders(masters) {
  const node = (id, type, name, props, extra = {}) => {
    const masterComponentId = masters[type];
    if (!masterComponentId) throw new Error(`No Published master component for ${type}. Ask the Admin to publish it.`);
    return { id, type, name, masterComponentId, props, ...extra };
  };
  const comp = (id, property = 'value') => ({ type: 'component', id, property });
  return { node, comp };
}

function loginDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, comp } = builders(masters);
  return {
    schemaVersion: '1.2',
    screen: { title: 'Login', routeName: 'login', isInitial: true, parameters: [], events: { onLoad: null, onFocus: null } },
    variables: [],
    dataSources: [
      {
        id: 'bnd_login001',
        kind: 'gateway',
        operationId: `${connectionId}:${schema}.${LOGIN_SP}`,
        inputs: [
          { param: 'UserId', from: comp('cmp_lguser01') },
          { param: 'Password', from: comp('cmp_lgpass01') },
        ],
        outputs: [],
        loadOn: 'manual',
      },
    ],
    components: [
      node('cmp_lgtitle1', 'Text', 'titleText', { text: 'Employee Demo', variant: 'heading1' }),
      node('cmp_lgsub001', 'Text', 'subtitleText', { text: 'Sign in with your demo user ID and password.', variant: 'caption' }),
      node('cmp_lguser01', 'TextBox', 'userIdBox', {
        label: 'User ID',
        placeholder: 'Enter your user ID',
        inputType: 'text',
        required: true,
        maxLength: 50,
      }),
      node('cmp_lgpass01', 'TextBox', 'passwordBox', {
        label: 'Password',
        placeholder: 'Enter your password',
        inputType: 'password',
        required: true,
        maxLength: 100,
      }),
      node('cmp_lgbtn001', 'Button', 'signInButton', { text: 'Sign in', variant: 'primary', fullWidth: true }, { events: { onPress: 'wf_login001' } }),
    ],
    workflows: [
      {
        id: 'wf_login001',
        name: 'Sign in',
        start: 'act_lgval001',
        nodes: [
          { id: 'act_lgval001', action: 'Validate', args: {}, next: 'act_lgcall01', onError: 'act_lgvmsg01' },
          { id: 'act_lgvmsg01', action: 'ShowMessage', args: { kind: 'toast', message: 'Please fill in the highlighted fields.' } },
          { id: 'act_lgcall01', action: 'CallDataSource', args: { dataSourceId: 'bnd_login001' }, next: 'act_lgchk001', onError: 'act_lgerr001' },
          { id: 'act_lgerr001', action: 'ShowMessage', args: { kind: 'alert', title: 'Cannot reach the server', message: ERROR_TEXT }, next: 'act_lgstp001' },
          {
            id: 'act_lgchk001',
            action: 'ResponseCondition',
            args: { path: MSG_CODE, operator: 'equals', value: '0' },
            nextTrue: 'act_lgnav001',
            nextFalse: 'act_lgfail01',
          },
          { id: 'act_lgfail01', action: 'ShowMessage', args: { kind: 'alert', title: 'Sign in failed', message: MSG_DESC }, next: 'act_lgstp002' },
          {
            id: 'act_lgnav001',
            action: 'Navigate',
            args: { routeName: 'employee', mode: 'replace', params: { userId: { type: 'response', path: '$.resultSets[0].rows[0].UserId' } } },
          },
          { id: 'act_lgstp001', action: 'StopWorkflow', args: {} },
          { id: 'act_lgstp002', action: 'StopWorkflow', args: {} },
        ],
      },
    ],
  };
}

function employeeDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, comp } = builders(masters);
  return {
    schemaVersion: '1.2',
    screen: {
      title: 'Employee',
      routeName: 'employee',
      isInitial: false,
      parameters: [{ name: 'userId', type: 'string', required: false }],
      events: { onLoad: 'wf_emload01', onFocus: null },
    },
    variables: [],
    dataSources: [
      {
        id: 'bnd_dept0001',
        kind: 'gateway',
        operationId: `${connectionId}:${schema}.${DEPT_SP}`,
        inputs: [],
        outputs: [{ resultSet: 0, path: '$', target: { component: 'cmp_emdept01', property: 'options' } }],
        loadOn: 'event',
      },
      {
        id: 'bnd_save0001',
        kind: 'gateway',
        operationId: `${connectionId}:${schema}.${SAVE_SP}`,
        inputs: [
          { param: 'EmployeeName', from: comp('cmp_emname01') },
          { param: 'Salary', from: comp('cmp_emsal001') },
          { param: 'DepartmentID', from: comp('cmp_emdept01') },
          { param: 'UserId', from: { type: 'screenParam', name: 'userId' } },
        ],
        outputs: [],
        loadOn: 'manual',
      },
    ],
    components: [
      node('cmp_emtitle1', 'Text', 'titleText', { text: 'Add employee', variant: 'heading2' }),
      node('cmp_emsub001', 'Text', 'subtitleText', { text: 'All fields are required.', variant: 'caption' }),
      node('cmp_emname01', 'TextBox', 'nameBox', {
        label: 'Employee name',
        placeholder: 'e.g. Priya Sharma',
        inputType: 'text',
        required: true,
        minLength: 2,
        maxLength: 100,
      }),
      node('cmp_emsal001', 'TextBox', 'salaryBox', {
        label: 'Monthly salary',
        placeholder: 'e.g. 45000',
        inputType: 'number',
        required: true,
        min: 1,
        max: 10000000,
        helpText: 'Between 1 and 10,000,000',
      }),
      node('cmp_emdept01', 'Dropdown', 'departmentBox', {
        label: 'Department',
        placeholder: 'Select department',
        required: true,
        options: { source: 'static', items: [] },
        valueField: 'DepartmentID',
        displayField: 'DepartmentName',
        searchable: false,
      }),
      node(
        'cmp_embtns01',
        'Columns',
        'buttonRow',
        { count: 2, gap: 'md', phone: 'keep' },
        {
          slots: {
            col1: [node('cmp_emsave01', 'Button', 'saveButton', { text: 'Save', variant: 'primary', fullWidth: true }, { events: { onPress: 'wf_emsave01' } })],
            col2: [
              node('cmp_emclr001', 'Button', 'clearButton', { text: 'Clear', variant: 'secondary', fullWidth: true }, { events: { onPress: 'wf_emclr001' } }),
            ],
          },
        },
      ),
      node('cmp_emout001', 'Button', 'signOutButton', { text: 'Sign out', variant: 'secondary', fullWidth: true }, { events: { onPress: 'wf_emout001' } }),
    ],
    workflows: [
      {
        id: 'wf_emload01',
        name: 'Load departments',
        start: 'act_emref001',
        nodes: [
          { id: 'act_emref001', action: 'Refresh', args: { dataSourceId: 'bnd_dept0001' }, onError: 'act_emrerr01' },
          { id: 'act_emrerr01', action: 'ShowMessage', args: { kind: 'alert', title: 'Departments not loaded', message: ERROR_TEXT } },
        ],
      },
      {
        id: 'wf_emsave01',
        name: 'Save employee',
        start: 'act_emval001',
        nodes: [
          { id: 'act_emval001', action: 'Validate', args: {}, next: 'act_emcall01', onError: 'act_emvmsg01' },
          { id: 'act_emvmsg01', action: 'ShowMessage', args: { kind: 'toast', message: 'Please correct the highlighted fields.' } },
          { id: 'act_emcall01', action: 'CallDataSource', args: { dataSourceId: 'bnd_save0001' }, next: 'act_emchk001', onError: 'act_emerr001' },
          { id: 'act_emerr001', action: 'ShowMessage', args: { kind: 'alert', title: 'Cannot reach the server', message: ERROR_TEXT }, next: 'act_emstp001' },
          {
            id: 'act_emchk001',
            action: 'ResponseCondition',
            args: { path: MSG_CODE, operator: 'equals', value: '0' },
            nextTrue: 'act_emok0001',
            nextFalse: 'act_emfail01',
          },
          { id: 'act_emfail01', action: 'ShowMessage', args: { kind: 'alert', title: 'Employee not saved', message: MSG_DESC }, next: 'act_emstp002' },
          { id: 'act_emok0001', action: 'ShowMessage', args: { kind: 'toast', title: 'Saved', message: MSG_DESC }, next: 'act_svreset1' },
          { id: 'act_svreset1', action: 'ResetForm', args: {} },
          { id: 'act_emstp001', action: 'StopWorkflow', args: {} },
          { id: 'act_emstp002', action: 'StopWorkflow', args: {} },
        ],
      },
      { id: 'wf_emclr001', name: 'Clear form', start: 'act_clreset1', nodes: [{ id: 'act_clreset1', action: 'ResetForm', args: {} }] },
      {
        id: 'wf_emout001',
        name: 'Sign out',
        start: 'act_emout001',
        nodes: [{ id: 'act_emout001', action: 'Navigate', args: { routeName: 'login', mode: 'replace' } }],
      },
    ],
  };
}

module.exports = { loginDesign, employeeDesign, PROCEDURES };
