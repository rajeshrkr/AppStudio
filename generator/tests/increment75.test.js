'use strict';

/**
 * Increment 75: "Call & check result" step (validator + generated code) and fields that drop their
 * validation message when corrected. Uses the Certificate Approval Demo designs.
 */
const { validateDesign } = require('../src');
const { generateProject } = require('../src/generator/projectGenerator');
const { iconPaths } = require('../src/generator/iconData');
const catalog = require('../src/catalog/componentCatalog.json');
const { detailsDesign } = require('../../test-projects/approval-demo/approvalDemoDesigns');

const masters = Object.fromEntries(Object.keys(catalog.components).map((t, i) => [t, i + 1]));
const approved = Object.entries(masters).map(([t, id]) => ({ ComponentID: id, AdapterKey: t, PublishStatus: 'Published', SourceType: 'BuiltIn' }));
const design = () => detailsDesign({ connectionId: 2, masters });
const wf = (d, name) => d.workflows.find((w) => w.name === name);

describe('Call & check result step', () => {
  test('the demo actions use it and validate', () => {
    const d = design();
    expect(wf(d, 'Authorize').nodes.map((n) => n.action)).toEqual(['Confirm', 'CallAndCheck', 'Navigate']);
    expect(wf(d, 'Return').nodes.map((n) => n.action)).toEqual(['Validate', 'ShowMessage', 'Confirm', 'CallAndCheck', 'Navigate']);
    expect(validateDesign(d).errors).toEqual([]);
  });

  test('validator checks the data source, paths, kinds and titles', () => {
    const d = design();
    const step = wf(d, 'Authorize').nodes.find((n) => n.action === 'CallAndCheck');
    Object.assign(step.args, { dataSourceId: 'bnd_missing1', codePath: 'MsgCode', onSuccess: 'popup', failureTitle: 'x'.repeat(61), successValue: '' });
    const messages = validateDesign(d).errors.map((e) => e.message);
    expect(messages).toEqual(
      expect.arrayContaining([
        'Data source "bnd_missing1" does not exist.',
        'Use a response path such as $.resultSets[0].rows[0].MsgCode.',
        'onSuccess must be toast, alert or none.',
        'failureTitle must be text of at most 60 characters.',
        'Success value must be text, e.g. "0".',
      ]),
    );
  });

  test('needs schema 1.2', () => {
    const d = design();
    d.schemaVersion = '1.1';
    expect(
      validateDesign(d)
        .errors.map((e) => e.message)
        .join(' '),
    ).toMatch(/CallAndCheck requires schemaVersion 1.2/);
  });
});

describe('Generated app', () => {
  // Generation needs a registered gateway operation for each data source.
  const d = design();
  const ops = d.dataSources.flatMap((x) =>
    ['Development', 'Testing'].map((environment) => ({
      operationKey: x.operationId,
      environment,
      accessType: /Authorize|Return/.test(x.operationId) ? 'Write' : 'Read',
      riskLevel: 'Low',
      allowedRoles: ['Anonymous'],
      parameters: x.inputs.map((i) => ({ name: i.param, direction: 'in' })),
      resultSets: null,
    })),
  );
  let r;
  try {
    r = generateProject({
      project: {
        projectId: 9,
        projectName: 'Approvals',
        currentVersion: '1.0.0',
        expoSlug: 'approvals',
        androidPackage: 'com.mobilecode.approvals',
        apiBaseUrlDev: 'https://api.example.com',
      },
      screens: [
        { screenId: 1, screenName: 'Approval Details', status: 'Active', designVersionNo: 1, design: { ...d, screen: { ...d.screen, isInitial: true } } },
      ],
      gateway: { operations: ops, projectProcedures: ops.map((o) => o.operationKey), baseUrls: { development: 'https://gateway.example.com', testing: 'https://gateway-test.example.com' } },
      approvedComponents: approved,
    });
  } catch (e) {
    r = { error: e };
  }

  test('generates with registered gateway operations', () => {
    expect(r.error && JSON.stringify(r.error.details || r.error.message)).toBeFalsy();
    expect(r.files.length).toBeGreaterThan(0);
  });

  const file = (pattern) => (r.files || []).find((f) => pattern.test(f.path))?.content || '';
  test('the action calls the one shared step; corrected fields drop their message', () => {
    const logic = file(/^screens\/.*approval-details\.logic\.js$/);
    // The step names its data call (not its design id) and says in words what it does.
    expect(logic).toMatch(/step\(\d+, "CallAndCheck", \{[^}]*"dataSourceId":"[a-z]\w*"/);
    expect(logic).toMatch(/DATA_SOURCE_IDS = \{[^}]*bnd_dtauth01: "[a-z]\w*"/);
    expect(logic).toMatch(/\/\/ \d+\. Call \w+\(\) and check its result code/);
    const screen = file(/^screens\/.*approval-details\.jsx$/);
    expect(screen).toMatch(/if \(c\.(\w+)\.error\) set\("\1", 'error', null\);/);
  });
});

describe('Detail view icons exist in the icon set', () => {
  test.each(['geo-alt', 'calendar', 'flag', 'file-earmark-text', 'person', 'currency-rupee', 'telephone', 'envelope', 'wrench', 'chat-left-text'])(
    '%s',
    (name) => {
      expect(iconPaths(name)).toBeTruthy();
    },
  );
});
