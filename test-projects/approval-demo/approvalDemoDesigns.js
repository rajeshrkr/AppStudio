'use strict';
/**
 * Design JSON for the three Certificate Approval Demo screens, built the same way the Screen Designer saves them.
 *   connectionId : project SQL connection that holds the demo procedures
 *   masters      : { AdapterKey: ComponentID } of Published master components (from GET /api/components)
 *   schema       : schema of the procedures (default dbo)
 *
 * Login -> Pending Approvals (List / Card List) -> Approval Details (AUTHORIZE / Return, documents, approval trail).
 */
const SP = {
  login: 'MobileCodeSample_Approver_Login_sp',
  list: 'MobileCodeSample_Cert_PendingList_sp',
  get: 'MobileCodeSample_Cert_Get_sp',
  docs: 'MobileCodeSample_Cert_Documents_sp',
  trail: 'MobileCodeSample_Cert_Trail_sp',
  authorize: 'MobileCodeSample_Cert_Authorize_sp',
  ret: 'MobileCodeSample_Cert_Return_sp',
};
const PROCEDURES = Object.values(SP);

const ERROR_TEXT = { type: 'formula', expr: 'error.message' };
const param = (name) => ({ type: 'screenParam', name });

function builders(masters) {
  const node = (id, type, name, props, extra = {}) => {
    const masterComponentId = masters[type];
    if (!masterComponentId) throw new Error(`No Published master component for ${type}. Ask the Admin to publish it.`);
    return { id, type, name, masterComponentId, props, ...extra };
  };
  const comp = (id, property = 'value') => ({ type: 'component', id, property });
  return { node, comp };
}

/**
 * Increment 75 "Call & check result" step: call the stored procedure, check MsgCode = 0, show MsgDesc.
 * Success follows `next`; a refusal (alert with MsgDesc) or an unreachable server ends the action.
 */
const callAndCheck = (p, dataSourceId, { failTitle, successTitle, onSuccess = 'toast' }, next) => ({
  id: `act_${p}call1`,
  action: 'CallAndCheck',
  args: { dataSourceId, onSuccess, onFailure: 'alert', ...(successTitle ? { successTitle } : {}), failureTitle: failTitle },
  ...(next ? { next } : {}),
});

function loginDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, comp } = builders(masters);
  return {
    schemaVersion: '1.2',
    screen: { title: 'Approver Sign In', routeName: 'login', isInitial: true, parameters: [], events: { onLoad: null, onFocus: null } },
    variables: [],
    dataSources: [
      {
        id: 'bnd_aplogin1',
        kind: 'gateway',
        operationId: `${connectionId}:${schema}.${SP.login}`,
        inputs: [
          { param: 'ApproverCode', from: comp('cmp_apuser01') },
          { param: 'Password', from: comp('cmp_appass01') },
        ],
        outputs: [],
        loadOn: 'manual',
      },
    ],
    components: [
      node('cmp_aptitle1', 'Text', 'titleText', { text: 'Certificate Approvals', variant: 'heading1' }),
      node('cmp_apsub001', 'Text', 'subtitleText', { text: 'Sign in with your approver ID (e.g. M01625).', variant: 'caption' }),
      node('cmp_apuser01', 'TextBox', 'approverIdBox', { label: 'Approver ID', placeholder: 'e.g. M01625', inputType: 'text', required: true, maxLength: 20 }),
      node('cmp_appass01', 'TextBox', 'passwordBox', {
        label: 'Password',
        placeholder: 'Enter your password',
        inputType: 'password',
        required: true,
        maxLength: 100,
      }),
      node('cmp_apbtn001', 'Button', 'signInButton', { text: 'Sign in', variant: 'primary', fullWidth: true }, { events: { onPress: 'wf_aplogin1' } }),
    ],
    workflows: [
      {
        id: 'wf_aplogin1',
        name: 'Sign in',
        start: 'act_aplval01',
        nodes: [
          { id: 'act_aplval01', action: 'Validate', args: {}, next: 'act_lgncall1', onError: 'act_aplvms01' },
          { id: 'act_aplvms01', action: 'ShowMessage', args: { kind: 'toast', message: 'Please fill in the highlighted fields.' } },
          callAndCheck('lgn', 'bnd_aplogin1', { failTitle: 'Sign in failed', onSuccess: 'none' }, 'act_aplnav01'),
          {
            id: 'act_aplnav01',
            action: 'Navigate',
            args: { routeName: 'approvals', mode: 'replace', params: { approverCode: { type: 'response', path: '$.resultSets[0].rows[0].ApproverCode' } } },
          },
        ],
      },
    ],
  };
}

function approvalsDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node } = builders(masters);
  return {
    schemaVersion: '1.2',
    screen: {
      title: 'Pending Approvals',
      routeName: 'approvals',
      isInitial: false,
      parameters: [{ name: 'approverCode', type: 'string', required: true }],
      // onFocus: when the screen opens and every time the user comes back from Approval Details.
      events: { onLoad: null, onFocus: 'wf_aplist01' },
    },
    variables: [],
    dataSources: [
      {
        id: 'bnd_aplist01',
        kind: 'gateway',
        operationId: `${connectionId}:${schema}.${SP.list}`,
        inputs: [{ param: 'ApproverCode', from: param('approverCode') }],
        outputs: [{ resultSet: 0, path: '$', target: { component: 'cmp_aplist01', property: 'rows' } }],
        loadOn: 'event',
      },
    ],
    components: [
      node('cmp_aplhead1', 'Text', 'headingText', { text: 'Waiting for your approval', variant: 'heading3' }),
      node('cmp_aplhint1', 'Text', 'hintText', { text: 'Tap a certificate to review and authorize or return it.', variant: 'caption' }),
      node(
        'cmp_aplist01',
        'CardList',
        'pendingList',
        {
          title: '',
          titleField: 'CertTitle',
          subtitleField: 'SubTitle',
          descriptionField: 'RaisedByText',
          statusField: 'ApprovalStatus',
          rightField: 'WeekYear',
          keyField: 'CertID',
          layout: 'card',
          showChevron: true,
          emptyText: 'Nothing is waiting for your approval.',
        },
        { events: { onItemPress: 'wf_apopen01' } },
      ),
      node('cmp_aplout01', 'Button', 'signOutButton', { text: 'Sign out', variant: 'secondary', fullWidth: true }, { events: { onPress: 'wf_aplout01' } }),
    ],
    workflows: [
      {
        id: 'wf_aplist01',
        name: 'Load pending certificates',
        start: 'act_aplref01',
        nodes: [
          { id: 'act_aplref01', action: 'Refresh', args: { dataSourceId: 'bnd_aplist01' }, onError: 'act_aplrer01' },
          { id: 'act_aplrer01', action: 'ShowMessage', args: { kind: 'alert', title: 'List not loaded', message: ERROR_TEXT } },
        ],
      },
      {
        id: 'wf_apopen01',
        name: 'Open certificate',
        start: 'act_aplnav02',
        nodes: [
          {
            id: 'act_aplnav02',
            action: 'Navigate',
            args: {
              routeName: 'approval-details',
              mode: 'push',
              params: { certId: { type: 'eventArg', path: 'row.CertID' }, approverCode: param('approverCode') },
            },
          },
        ],
      },
      {
        id: 'wf_aplout01',
        name: 'Sign out',
        start: 'act_aplout01',
        nodes: [{ id: 'act_aplout01', action: 'Navigate', args: { routeName: 'login', mode: 'replace' } }],
      },
    ],
  };
}

function detailsDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, comp } = builders(masters);
  const op = (name) => `${connectionId}:${schema}.${name}`;
  const row = (column) => `$[0].${column}`;
  // Detail value with an icon and no label, as in the reference screen.
  const field = (id, name, icon) => node(id, 'DisplayField', name, { label: '', icon, iconPosition: 'left', emptyText: '—' });
  const outputs = [
    ['cmp_dttitle1', 'text', 'CertTitle'],
    ['cmp_dtloc001', 'value', 'Location'],
    ['cmp_dttype01', 'value', 'CertType'],
    ['cmp_dtwork01', 'value', 'WorkCentre'],
    ['cmp_dtweek01', 'value', 'WeekYear'],
    ['cmp_dtraise1', 'value', 'RaisedBy'],
    ['cmp_dtappr01', 'value', 'ApproverText'],
    ['cmp_dtperd01', 'value', 'PeriodText'],
    ['cmp_dtstat01', 'value', 'WorkStatus'],
  ].map(([component, property, column]) => ({ resultSet: 0, path: row(column), target: { component, property } }));
  const actionInputs = (extra) => [{ param: 'CertID', from: param('certId') }, { param: 'ApproverCode', from: param('approverCode') }, ...extra];

  return {
    schemaVersion: '1.2',
    screen: {
      title: 'Approval Details',
      routeName: 'approval-details',
      isInitial: false,
      parameters: [
        { name: 'certId', type: 'number', required: true },
        { name: 'approverCode', type: 'string', required: true },
      ],
      events: { onLoad: 'wf_dtload01', onFocus: null },
    },
    variables: [],
    dataSources: [
      { id: 'bnd_dtget001', kind: 'gateway', operationId: op(SP.get), inputs: actionInputs([]), outputs, loadOn: 'event' },
      {
        id: 'bnd_dtdocs01',
        kind: 'gateway',
        operationId: op(SP.docs),
        inputs: [{ param: 'CertID', from: param('certId') }],
        outputs: [{ resultSet: 0, path: '$', target: { component: 'cmp_dtdocl01', property: 'rows' } }],
        loadOn: 'manual',
      },
      {
        id: 'bnd_dttrail1',
        kind: 'gateway',
        operationId: op(SP.trail),
        inputs: [{ param: 'CertID', from: param('certId') }],
        outputs: [{ resultSet: 0, path: '$', target: { component: 'cmp_dttrl001', property: 'rows' } }],
        loadOn: 'manual',
      },
      { id: 'bnd_dtauth01', kind: 'gateway', operationId: op(SP.authorize), inputs: actionInputs([]), outputs: [], loadOn: 'manual' },
      {
        id: 'bnd_dtret001',
        kind: 'gateway',
        operationId: op(SP.ret),
        inputs: actionInputs([{ param: 'Reason', from: comp('cmp_dtrsn001') }]),
        outputs: [],
        loadOn: 'manual',
      },
    ],
    components: [
      node(
        'cmp_dtcard01',
        'Container',
        'certificateCard',
        { direction: 'vertical', border: true },
        {
          children: [
            node('cmp_dttitle1', 'Text', 'certificateTitle', { text: 'Loading…', variant: 'heading3' }),
            node(
              'cmp_dtcols01',
              'Columns',
              'detailColumns',
              { count: 2, gap: 'md', phone: 'keep' },
              {
                slots: {
                  col1: [
                    field('cmp_dtloc001', 'locationField', 'geo-alt'),
                    field('cmp_dtwork01', 'workCentreField', 'wrench'),
                    field('cmp_dtraise1', 'raisedByField', 'person'),
                    field('cmp_dtperd01', 'periodField', 'calendar'),
                  ],
                  col2: [
                    field('cmp_dttype01', 'typeField', 'file-earmark-text'),
                    field('cmp_dtweek01', 'weekField', 'calendar-week'),
                    field('cmp_dtappr01', 'approverField', 'person'),
                    field('cmp_dtstat01', 'statusField', 'file-earmark-text'),
                  ],
                },
              },
            ),
            node('cmp_dtdiv001', 'Divider', 'cardDivider', {}),
            node(
              'cmp_dticons1',
              'Container',
              'iconRow',
              { direction: 'horizontal', border: false },
              {
                children: [
                  node(
                    'cmp_dtdocb01',
                    'Icon',
                    'documentsIcon',
                    { name: 'file-earmark-richtext', size: 26, label: 'Documents' },
                    {
                      events: { onPress: 'wf_dtdocs01' },
                      style: { borderWidth: 1, borderColor: '#dbe4f0', borderRadius: 10, paddingVertical: 12, paddingHorizontal: 12, color: '#4b5a70' },
                    },
                  ),
                  node(
                    'cmp_dttrlb01',
                    'Icon',
                    'trailIcon',
                    { name: 'diagram-3', size: 26, label: 'Approval trail' },
                    {
                      events: { onPress: 'wf_dttrail1' },
                      style: { borderWidth: 1, borderColor: '#dbe4f0', borderRadius: 10, paddingVertical: 12, paddingHorizontal: 12, color: '#4b5a70' },
                    },
                  ),
                ],
              },
            ),
          ],
        },
      ),
      node(
        'cmp_dtrbox01',
        'Container',
        'reasonCard',
        { direction: 'vertical', border: true },
        {
          children: [
            node('cmp_dtrsn001', 'TextBox', 'rejectReasonBox', {
              label: 'Reject Reason',
              placeholder: 'Enter Reject Reason',
              inputType: 'multiline',
              maxLength: 500,
              minLength: 5,
              required: true,
              requiredMessage: 'Enter the reject reason before returning this certificate.',
              helpText: 'Needed only for Return.',
            }),
          ],
        },
      ),
      node(
        'cmp_dtbtns01',
        'Columns',
        'actionButtons',
        { count: 2, gap: 'md', phone: 'keep' },
        {
          slots: {
            col1: [
              node(
                'cmp_dtauth01',
                'Button',
                'authorizeButton',
                { text: 'AUTHORIZE', variant: 'primary', fullWidth: true },
                { events: { onPress: 'wf_dtauth01' }, style: { backgroundColor: '#14b86f', borderColor: '#14b86f' } },
              ),
            ],
            col2: [
              node('cmp_dtret001', 'Button', 'returnButton', { text: 'Return', variant: 'danger', fullWidth: true }, { events: { onPress: 'wf_dtret001' } }),
            ],
          },
        },
      ),
      node(
        'cmp_dtdocm01',
        'Modal',
        'documentsModal',
        { title: 'Documents', size: 'medium', showClose: true, dismissOnBackdrop: true },
        {
          children: [
            node('cmp_dtdocl01', 'CardList', 'documentsList', {
              title: '',
              titleField: 'DocName',
              subtitleField: 'DocInfo',
              descriptionField: 'UploadedText',
              statusField: '',
              rightField: 'UploadedOn',
              keyField: 'DocumentID',
              layout: 'list',
              showChevron: false,
              emptyText: 'No documents attached.',
            }),
          ],
        },
      ),
      node(
        'cmp_dttrlm01',
        'Modal',
        'trailModal',
        { title: 'Approval trail', size: 'medium', showClose: true, dismissOnBackdrop: true },
        {
          children: [
            node('cmp_dttrl001', 'Workflow', 'approvalTrail', {
              title: '',
              nameField: 'ActorName',
              statusField: 'StepStatus',
              updatedTimeField: 'ActionTime',
              orderField: 'StepNo',
              showOrder: true,
              emptyText: 'No approval history.',
            }),
          ],
        },
      ),
    ],
    workflows: [
      {
        id: 'wf_dtload01',
        name: 'Load certificate',
        start: 'act_dtlcal01',
        nodes: [
          { id: 'act_dtlcal01', action: 'CallDataSource', args: { dataSourceId: 'bnd_dtget001' }, next: 'act_dtlchk01', onError: 'act_dtlerr01' },
          { id: 'act_dtlerr01', action: 'ShowMessage', args: { kind: 'alert', title: 'Certificate not loaded', message: ERROR_TEXT } },
          {
            id: 'act_dtlchk01',
            action: 'ResponseCondition',
            args: { path: '$.resultSets[0].rows[0].CertID', operator: 'notEmpty' },
            nextTrue: 'act_dtlstp01',
            nextFalse: 'act_dtlnf001',
          },
          {
            id: 'act_dtlnf001',
            action: 'ShowMessage',
            args: { kind: 'alert', title: 'Not available', message: 'This certificate is not assigned to you.' },
            next: 'act_dtlbck01',
          },
          { id: 'act_dtlbck01', action: 'Navigate', args: { back: true } },
          { id: 'act_dtlstp01', action: 'StopWorkflow', args: {} },
        ],
      },
      {
        id: 'wf_dtauth01',
        name: 'Authorize',
        start: 'act_dtacnf01',
        nodes: [
          {
            id: 'act_dtacnf01',
            action: 'Confirm',
            args: {
              title: 'Authorize certificate',
              message: { type: 'component', id: 'cmp_dttitle1', property: 'text' },
              okText: 'Authorize',
              cancelText: 'Cancel',
            },
            next: 'act_autcall1',
          },
          callAndCheck('aut', 'bnd_dtauth01', { failTitle: 'Not authorized', successTitle: 'Authorized' }, 'act_dtabck01'),
          { id: 'act_dtabck01', action: 'Navigate', args: { back: true } },
        ],
      },
      {
        id: 'wf_dtret001',
        name: 'Return',
        start: 'act_dtrval01',
        nodes: [
          { id: 'act_dtrval01', action: 'Validate', args: { container: 'cmp_dtrbox01' }, next: 'act_dtrcnf01', onError: 'act_dtrvms01' },
          { id: 'act_dtrvms01', action: 'ShowMessage', args: { kind: 'toast', message: 'Enter the reject reason first.' } },
          {
            id: 'act_dtrcnf01',
            action: 'Confirm',
            args: { title: 'Return certificate', message: 'Return this certificate to the originator?', okText: 'Return', cancelText: 'Cancel' },
            next: 'act_retcall1',
          },
          callAndCheck('ret', 'bnd_dtret001', { failTitle: 'Not returned', successTitle: 'Returned' }, 'act_dtrbck01'),
          { id: 'act_dtrbck01', action: 'Navigate', args: { back: true } },
        ],
      },
      {
        id: 'wf_dtdocs01',
        name: 'Show documents',
        start: 'act_dtdref01',
        nodes: [
          { id: 'act_dtdref01', action: 'Refresh', args: { dataSourceId: 'bnd_dtdocs01' }, next: 'act_dtdopn01', onError: 'act_dtderr01' },
          { id: 'act_dtderr01', action: 'ShowMessage', args: { kind: 'alert', title: 'Documents not loaded', message: ERROR_TEXT } },
          { id: 'act_dtdopn01', action: 'OpenModal', args: { modal: 'cmp_dtdocm01' } },
        ],
      },
      {
        id: 'wf_dttrail1',
        name: 'Show approval trail',
        start: 'act_dttref01',
        nodes: [
          { id: 'act_dttref01', action: 'Refresh', args: { dataSourceId: 'bnd_dttrail1' }, next: 'act_dttopn01', onError: 'act_dtterr01' },
          { id: 'act_dtterr01', action: 'ShowMessage', args: { kind: 'alert', title: 'Trail not loaded', message: ERROR_TEXT } },
          { id: 'act_dttopn01', action: 'OpenModal', args: { modal: 'cmp_dttrlm01' } },
        ],
      },
    ],
  };
}

module.exports = { loginDesign, approvalsDesign, detailsDesign, PROCEDURES };
