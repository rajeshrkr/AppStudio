import { CATALOG, defaultPropsFor } from '../screenDesigner/model/catalogModel';
import { planFromPrompt } from './aiDesignPlanner';

const ADAPTER_ALIASES = Object.freeze({ TextInput: 'TextBox', Label: 'DisplayField' });

/** Only the selected project's immutable, published release is authoritative. */
export function resolveProjectCapabilities(assignment, releaseItems) {
  if (!assignment?.ReleaseID) throw new Error('Assign a published Component Library release to this project first.');
  if (!Array.isArray(releaseItems)) throw new Error('Could not verify the assigned component release.');
  const allowed = new Map();
  for (const item of releaseItems) {
    if (item.PublishStatus !== 'Published' || item.SourceType === 'ThirdParty') continue;
    const type = ADAPTER_ALIASES[item.AdapterKey] || item.AdapterKey;
    const id = Number(item.ComponentID);
    if (!CATALOG.components[type] || !Number.isSafeInteger(id) || id <= 0) continue;
    if (!allowed.has(type)) allowed.set(type, { masterComponentId: id, label: item.DisplayName || type });
  }
  if (!allowed.size) throw new Error('The assigned library has no supported published components.');
  return { releaseId: Number(assignment.ReleaseID), version: assignment.VersionLabel, allowed };
}

/** Review-only plan; every component is checked against the assigned release. */
export function planForProject(prompt, options, capabilities) {
  const draft = planFromPrompt(prompt, options);
  const limitations = [...draft.limitations];
  const screens = draft.screens.map((screen) => {
    const components = screen.components.flatMap((component, index) => {
      const approved = capabilities.allowed.get(component.type);
      if (!approved) {
        limitations.push(`${screen.name}: ${component.type} omitted; not available in project library v${capabilities.version}.`);
        return [];
      }
      const validProps = new Set([
        ...(CATALOG.commonProps || []).map((p) => p.key),
        ...(CATALOG.components[component.type].props || []).map((p) => p.key),
        ...(CATALOG.components[component.type].input ? (CATALOG.inputProps || []).map((p) => p.key) : []),
      ]);
      const props = Object.fromEntries(Object.entries({ ...defaultPropsFor(component.type), ...component.props }).filter(([key]) => validProps.has(key)));
      return [{ id: `${screen.name.toLowerCase().replace(/\W+/g, '-')}-${index + 1}`, type: component.type, label: approved.label, masterComponentId: approved.masterComponentId, props }];
    });
    return { ...screen, components, events: [] };
  });
  return { ...draft, screens, limitations: [...new Set(limitations)], libraryReleaseId: capabilities.releaseId, libraryVersion: capabilities.version, status: 'review-only', executable: false };
}

export function serializeReview(plan) {
  if (!plan || plan.status !== 'review-only' || plan.executable !== false) throw new Error('Only validated review drafts can be exported.');
  return JSON.stringify({ format: 'RNLCS_AI_DESIGN_REVIEW', version: 1, ...plan }, null, 2);
}
