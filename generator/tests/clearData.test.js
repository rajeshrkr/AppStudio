'use strict';
const { loadTemplateModule } = require('../src/shared/templateModule');
const { clearDataPatches, clearableComponents } = loadTemplateModule('validation.js');
const design = { components: [
  { id: 'form', type: 'Container', children: [
    { id: 'department', type: 'Dropdown', props: { value: 'D1' } },
    { id: 'trail', type: 'Workflow', props: {} },
    { id: 'grid', type: 'DataGrid', props: {} },
  ] },
  { id: 'name', type: 'TextBox', props: {} },
] };
const components = clearableComponents(design);
test('selected component clears only selected value and does not clear dropdown options', () => {
  expect(clearDataPatches(components, { scope: 'selected', targets: ['department'] })).toEqual([
    { id: 'department', patch: { value: null, error: null } },
  ]);
});
test('container clears nested workflow and grid but not outside field', () => {
  const patches = clearDataPatches(components, { scope: 'container', container: 'form' });
  expect(patches.map((p) => p.id)).toEqual(['department', 'trail', 'grid']);
  expect(patches.find((p) => p.id === 'grid').patch.rows).toEqual([]);
  expect(patches.find((p) => p.id === 'trail').patch.rows).toEqual([]);
});
test('reset restores initial state without touching unrelated props', () => {
  expect(clearDataPatches(components, { scope: 'selected', targets: ['department'], mode: 'initial' }, { department: { value: 'D2' } })[0].patch.value).toBe('D2');
});
