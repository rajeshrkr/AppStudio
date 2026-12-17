'use strict';

/**
 * Built-in component editor: a published component is never changed (saving makes or updates a Draft revision);
 * invalid changes and code that does not compile or holds a secret are refused; a project takes each component's
 * customization from the revision in its library version.
 */
jest.mock('../../src/shared/db/procedureClient', () => {
  const actual = jest.requireActual('../../src/shared/db/procedureClient');
  return { ...actual, executeProcedure: jest.fn(), executeProcedureSingle: jest.fn() };
});
const { executeProcedure, executeProcedureSingle } = require('../../src/shared/db/procedureClient');
const { standardComponentSource } = require('rnlcs-generator');
const service = require('../../src/features/components/componentCustomizationService');

const def = (customization) => JSON.stringify({ componentKey: 'TextBox', sourceType: 'BuiltIn', adapterKey: 'TextBox', ...(customization ? { customization } : {}) });
let rows;
const params = (call) => Object.fromEntries(call[1].map((p) => [p.name, p.value]));

beforeEach(() => {
  rows = [
    { ComponentID: 2, ComponentKey: 'TextBox', DisplayName: 'Text Box', SourceType: 'BuiltIn', AdapterKey: 'TextBox', DefinitionJson: def(), PublishStatus: 'Published', VersionNumber: 1, RootComponentID: 2 },
    { ComponentID: 3, ComponentKey: 'Button', DisplayName: 'Button', SourceType: 'BuiltIn', AdapterKey: 'Button', DefinitionJson: def(), PublishStatus: 'Published', VersionNumber: 1, RootComponentID: 3 },
  ];
  executeProcedure.mockReset();
  executeProcedureSingle.mockReset();
  executeProcedure.mockImplementation(async (name, p) => {
    if (name === 'MobileCode_Component_List_sp') {
      const publishedOnly = p.find((x) => x.name === 'PublishedOnly').value;
      return { recordsets: [rows.filter((r) => !publishedOnly || r.PublishStatus === 'Published')] };
    }
    if (name === 'MobileCode_ComponentRelease_Items_sp') return { recordsets: [[{ ...rows.find((r) => r.ComponentID === 60), RootComponentID: 2 }]] };
    throw new Error(`unexpected ${name}`);
  });
  executeProcedureSingle.mockImplementation(async (name, p) => {
    const v = Object.fromEntries(p.map((x) => [x.name, x.value]));
    if (name === 'MobileCode_Component_CreateRevision_sp') {
      const src = rows.find((r) => r.ComponentID === v.SourceComponentID);
      const row = { ...src, ComponentID: 60, ComponentKey: v.NewComponentKey, PublishStatus: 'Draft', VersionNumber: src.VersionNumber + 1, PreviousComponentID: src.ComponentID, RootComponentID: src.RootComponentID };
      rows.push(row);
      return { ComponentID: 60, ComponentKey: v.NewComponentKey, PreviousComponentID: src.ComponentID, VersionNumber: row.VersionNumber, PublishStatus: 'Draft' };
    }
    if (name === 'MobileCode_Component_Save_sp') {
      const row = rows.find((r) => r.ComponentKey === v.ComponentKey);
      row.DefinitionJson = v.DefinitionJson;
      return { ComponentID: row.ComponentID, ComponentKey: row.ComponentKey, PublishStatus: row.PublishStatus };
    }
    if (name === 'MobileCode_ProjectComponentRelease_Get_sp') return { ReleaseID: 9, VersionLabel: 'v2' };
    throw new Error(`unexpected ${name}`);
  });
});

const CUSTOM = {
  props: { placeholder: { label: 'Hint', default: 'Mobile number', hidden: false } },
  addedProps: [{ key: 'countryCode', label: 'Country code', editor: 'select', options: ['+91', '+971'], default: '+91' }],
  events: [{ key: 'onLongPress', label: 'long pressed' }],
};

test('editor data: the component, the standard properties and events, the standard code', async () => {
  const data = await service.editorData(2, {});
  expect(data.component).toMatchObject({ componentId: 2, type: 'TextBox', publishStatus: 'Published' });
  expect(data.standard.propDefs.map((p) => p.key)).toEqual(expect.arrayContaining(['label', 'placeholder', 'inputType']));
  expect(data.standard.events).toEqual(expect.arrayContaining(['onChange']));
  expect(data.codeFile).toBe('components/TextBox.jsx');
  expect(data.standardSource).toBe(standardComponentSource('TextBox'));
});

test('saving a published component makes a Draft revision with the customization; the published one is unchanged', async () => {
  const saved = await service.saveCustomization(2, CUSTOM, 1, {});
  expect(saved).toEqual({ componentId: 60, componentKey: 'TextBox_v2', versionNumber: 2, publishStatus: 'Draft', created: true });
  expect(JSON.parse(rows.find((r) => r.ComponentID === 2).DefinitionJson).customization).toBeUndefined();
  const stored = JSON.parse(rows.find((r) => r.ComponentID === 60).DefinitionJson).customization;
  expect(stored.props).toEqual({ placeholder: { label: 'Hint', default: 'Mobile number' } }); // hidden: false is not kept
  expect(stored.addedProps[0].key).toBe('countryCode');
  // Saving again (from the published one or the draft) updates the same draft.
  const again = await service.saveCustomization(2, { ...CUSTOM, events: [] }, 1, {});
  expect(again).toMatchObject({ componentId: 60, created: false });
  expect(executeProcedureSingle.mock.calls.filter(([n]) => n === 'MobileCode_Component_CreateRevision_sp')).toHaveLength(1);
});

test('the standard code is not kept as edited; edited code that does not compile or holds a secret is refused', async () => {
  await service.saveCustomization(2, { source: standardComponentSource('TextBox') }, 1, {});
  expect(JSON.parse(rows.find((r) => r.ComponentID === 60).DefinitionJson).customization).toEqual({});
  await expect(service.saveCustomization(2, { source: 'export default function X() { return <View>; }' }, 1, {})).rejects.toMatchObject({
    details: [expect.objectContaining({ field: 'source', message: expect.stringMatching(/does not compile/) })],
  });
  await expect(service.saveCustomization(2, { source: 'export default function X() { const k = "AKIAIOSFODNN7EXAMPLE"; return null; }' }, 1, {})).rejects.toMatchObject({
    details: [expect.objectContaining({ field: 'source', message: expect.stringMatching(/looks like/) })],
  });
});

test('invalid customizations are refused with the reason', async () => {
  await expect(service.saveCustomization(3, { props: { text: { hidden: true } } }, 1, {})).rejects.toMatchObject({
    statusCode: 400,
    details: [expect.objectContaining({ field: 'props.text.hidden', message: expect.stringMatching(/required and cannot be hidden/) })],
  });
});

test('a project takes the customization of the revision in its library version, also for components placed from the older one', async () => {
  await service.saveCustomization(2, CUSTOM, 1, {});
  rows.find((r) => r.ComponentID === 60).PublishStatus = 'Published';
  const map = await service.projectCustomizations(5, {});
  expect(Object.keys(map).sort()).toEqual(['2', '60']); // master 2 (older revision) follows revision 60 of the library version
  expect(map[2].addedProps[0].key).toBe('countryCode');
  expect(map[3]).toBeUndefined(); // Button: not customized
});
