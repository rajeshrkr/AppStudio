'use strict';
/**
 * Built-in component editor (Admin, Component Library): customize a built-in component without code (labels,
 * defaults, hidden properties, list choices) or extend it (added properties, events, edited React Native code).
 *
 * The customization is kept in the master component's DefinitionJson (customization). A published component is never
 * changed: saving creates (or updates) a Draft revision of it; the Admin publishes the revision, publishes a library
 * version, and Project Managers choose that version for their project (as for every library change).
 *
 * A project uses, for each component, the revision in its library version (same root component); components placed
 * from an older revision follow it. Without a library version: the component's own definition.
 */
const { parse } = require('@babel/parser');
const { customizationProblems, standardComponentSource, componentFileOf, findSecret, COMPONENT_TYPES } = require('rnlcs-generator');
const { executeProcedure, executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { AppError } = require('../../shared/errors/AppError');
const { publishedComponents } = require('./componentPolicy');

/** Old adapter names of the first library seed -> component types. */
const ADAPTER_TYPES = Object.freeze({ TextInput: 'TextBox', Label: 'DisplayField' });
const typeOf = (row) => ADAPTER_TYPES[row.AdapterKey] || row.AdapterKey;

const parseJson = (text) => {
  try {
    return JSON.parse(text || '{}');
  } catch {
    return {};
  }
};

async function allComponents(ctx) {
  const r = await executeProcedure('MobileCode_Component_List_sp', [param.bit('PublishedOnly', false)], ctx);
  return r.recordsets[0] || [];
}

/** What the editor needs: the component, its customization, the standard properties / events, the code. */
async function editorData(componentId, ctx) {
  const rows = await allComponents(ctx);
  const row = rows.find((r) => Number(r.ComponentID) === Number(componentId));
  if (!row) throw AppError.notFound('Component not found.');
  const type = typeOf(row);
  const base = COMPONENT_TYPES[type];
  if (row.SourceType !== 'BuiltIn' || !base) throw AppError.badRequest('Only built-in components can be edited here.');
  const definition = parseJson(row.DefinitionJson);
  const customization = definition.customization || {};
  const lineage = rows.filter((r) => Number(r.RootComponentID) === Number(row.RootComponentID)).sort((a, b) => a.VersionNumber - b.VersionNumber);
  return {
    component: {
      componentId: row.ComponentID,
      componentKey: row.ComponentKey,
      displayName: row.DisplayName,
      type,
      versionNumber: row.VersionNumber,
      publishStatus: row.PublishStatus,
      rootComponentId: row.RootComponentID,
    },
    versions: lineage.map((r) => ({ componentId: r.ComponentID, componentKey: r.ComponentKey, versionNumber: r.VersionNumber, publishStatus: r.PublishStatus, updatedAt: r.UpdatedAt })),
    customization,
    standard: { label: base.label, propDefs: base.propDefs, events: base.events },
    codeFile: componentFileOf(type),
    standardSource: standardComponentSource(type),
  };
}

/** Problems of the edited code: must parse as a React Native component, no secrets. */
function sourceProblems(source) {
  if (typeof source !== 'string' || !source.trim()) return [];
  const out = [];
  try {
    parse(source, { sourceType: 'module', plugins: ['jsx'], errorRecovery: false });
  } catch (e) {
    out.push({ field: 'source', message: `Code does not compile: ${String(e.message).replace(/\s*\(\d+:\d+\)$/, '')} (line ${e.loc ? e.loc.line : '?'}).` });
  }
  const secret = findSecret(source);
  if (secret) out.push({ field: 'source', message: `Code contains what looks like a ${secret}: secrets never go into the app.` });
  return out;
}

/** A clean customization: empty parts left out; the standard code is not kept as "edited". */
function normalize(customization, type) {
  const c = customization || {};
  const out = {};
  const props = Object.fromEntries(
    Object.entries(c.props || {})
      .map(([k, o]) => [k, Object.fromEntries(Object.entries(o || {}).filter(([name, v]) => v !== undefined && v !== null && v !== '' && !(name === 'hidden' && v === false)))])
      .filter(([, o]) => Object.keys(o).length),
  );
  if (Object.keys(props).length) out.props = props;
  if (Array.isArray(c.addedProps) && c.addedProps.length) out.addedProps = c.addedProps;
  if (Array.isArray(c.events) && c.events.length) out.events = c.events;
  const source = typeof c.source === 'string' ? c.source.replace(/\r\n/g, '\n') : null;
  if (source && source.trim() && source !== standardComponentSource(type)) out.source = source;
  return out;
}

/**
 * Saves a customization as a Draft revision of the component (a published one is never changed).
 * Returns the draft: { componentId, componentKey, versionNumber, publishStatus, created }.
 */
async function saveCustomization(componentId, customization, userId, ctx) {
  const rows = await allComponents(ctx);
  const row = rows.find((r) => Number(r.ComponentID) === Number(componentId));
  if (!row) throw AppError.notFound('Component not found.');
  const type = typeOf(row);
  const base = COMPONENT_TYPES[type];
  if (row.SourceType !== 'BuiltIn' || !base) throw AppError.badRequest('Only built-in components can be edited here.');
  const clean = normalize(customization, type);
  const problems = [...customizationProblems(clean, { propDefs: base.propDefs, events: base.events }), ...sourceProblems(clean.source)];
  if (problems.length) throw AppError.badRequest('The component changes are not valid.', problems);

  // The draft to write: this one if it is a draft, else the lineage's newest draft, else a new revision.
  const lineage = rows.filter((r) => Number(r.RootComponentID) === Number(row.RootComponentID));
  let draft = row.PublishStatus === 'Draft' ? row : lineage.filter((r) => r.PublishStatus === 'Draft').sort((a, b) => b.VersionNumber - a.VersionNumber)[0];
  let created = false;
  if (!draft) {
    const newest = lineage.filter((r) => r.PublishStatus === 'Published').sort((a, b) => b.VersionNumber - a.VersionNumber)[0] || row;
    const root = lineage.find((r) => Number(r.ComponentID) === Number(row.RootComponentID)) || row;
    const taken = new Set(rows.map((r) => r.ComponentKey));
    let key = `${root.ComponentKey}_v${newest.VersionNumber + 1}`.slice(0, 80);
    for (let n = 2; taken.has(key); n += 1) key = `${root.ComponentKey}_v${newest.VersionNumber + 1}_${n}`.slice(0, 80);
    draft = await executeProcedureSingle(
      'MobileCode_Component_CreateRevision_sp',
      [param.int('SourceComponentID', newest.ComponentID), param.nvarchar('NewComponentKey', key, 80), param.int('CreatedBy', userId)],
      ctx,
    );
    draft = { ...newest, ...draft };
    created = true;
  }
  const definition = { ...parseJson(draft.DefinitionJson || row.DefinitionJson), customization: clean };
  const saved = await executeProcedureSingle(
    'MobileCode_Component_Save_sp',
    [
      param.nvarchar('ComponentKey', draft.ComponentKey, 80),
      param.nvarchar('DisplayName', draft.DisplayName || row.DisplayName, 120),
      param.nvarchar('SourceType', 'BuiltIn', 20),
      param.nvarchar('PackageName', null, 150),
      param.nvarchar('PackageVersion', null, 60),
      param.nvarchar('AdapterKey', draft.AdapterKey || row.AdapterKey, 80),
      param.nvarchar('DefinitionJson', JSON.stringify(definition)),
      param.int('CreatedBy', userId),
    ],
    ctx,
  );
  return { componentId: saved.ComponentID, componentKey: saved.ComponentKey, versionNumber: draft.VersionNumber, publishStatus: saved.PublishStatus, created };
}

/**
 * The customizations a project's screens use: { [masterComponentId]: customization } for every published component,
 * taken from the revision of the same root component in the project's library version (if it has one).
 */
async function projectCustomizations(projectId, ctx) {
  const published = await publishedComponents(ctx);
  const assignment = await executeProcedureSingle('MobileCode_ProjectComponentRelease_Get_sp', [param.int('ProjectID', projectId)], ctx).catch(() => null);
  let releaseByRoot = new Map();
  if (assignment && assignment.ReleaseID) {
    const items = (await executeProcedure('MobileCode_ComponentRelease_Items_sp', [param.int('ReleaseID', assignment.ReleaseID)], ctx)).recordsets[0] || [];
    releaseByRoot = new Map(items.map((i) => [Number(i.RootComponentID || i.ComponentID), i]));
  }
  const out = {};
  published.forEach((row) => {
    const source = releaseByRoot.get(Number(row.RootComponentID || row.ComponentID)) || row;
    const custom = parseJson(source.DefinitionJson).customization;
    if (custom && Object.keys(custom).length) out[row.ComponentID] = custom;
  });
  return out;
}

module.exports = { editorData, saveCustomization, projectCustomizations, sourceProblems, normalize };
