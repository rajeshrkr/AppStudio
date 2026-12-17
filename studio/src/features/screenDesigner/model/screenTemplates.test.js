import { describe, expect, test } from 'vitest';
import { validateDesign } from '../../../../../generator/src/validation/designValidator';
import { applyScreenTemplate, SCREEN_TEMPLATES, templateTypes } from './screenTemplates';
import { allNodes } from './treeOps';
import { applyAllDesignFixes, designCheck } from '@app-template/shared/designSystem';
import { buildTheme } from '@app-template/services/appTheme';

const empty = () => ({
  schemaVersion: '1.1',
  screen: { screenId: 1, title: '', routeName: 'new-screen', isInitial: false, parameters: [], events: { onLoad: null, onFocus: null, onRefresh: null, onLeave: null } },
  variables: [],
  dataSources: [],
  components: [],
  workflows: [],
});
const ALL_TYPES = [...new Set(SCREEN_TEMPLATES.flatMap((t) => templateTypes(t.key)))];
const masters = Object.fromEntries(ALL_TYPES.map((t, i) => [t, 100 + i]));
const theme = buildTheme(null);

describe('screen templates', () => {
  test('eight templates', () => {
    expect(SCREEN_TEMPLATES.map((t) => t.key)).toEqual(['login', 'dashboard', 'list', 'detail', 'form', 'wizard', 'profile', 'success']);
  });

  test.each(SCREEN_TEMPLATES.map((t) => t.key))('%s is a valid design that passes the design check', (key) => {
    const { design } = applyScreenTemplate(empty(), key, { masters });
    expect(validateDesign(design).errors).toEqual([]);
    const nodes = allNodes(design).map((x) => x.node);
    expect(nodes.length).toBeGreaterThan(1);
    expect(nodes.every((x) => x.masterComponentId)).toBe(true);
    expect(design.screen.title).toBeTruthy();
    const check = designCheck(design, theme);
    expect(check.issues.filter((i) => i.severity !== 'info')).toEqual([]);
    expect(check.score).toBeGreaterThanOrEqual(90);
  });

  test('missing masters are named', () => {
    expect(() => applyScreenTemplate(empty(), 'login', { masters: { Container: 1 } })).toThrow(/Not published as master components: .*Icon/);
  });

  test('adds below existing components, or replaces them; keeps an existing title and unique names', () => {
    const once = applyScreenTemplate({ ...empty(), screen: { ...empty().screen, title: 'Mine' } }, 'list', { masters }).design;
    const twice = applyScreenTemplate(once, 'list', { masters }).design;
    expect(twice.screen.title).toBe('Mine');
    expect(twice.components.length).toBe(once.components.length * 2);
    const names = allNodes(twice).map((x) => x.node.name);
    expect(new Set(names).size).toBe(names.length);
    expect(validateDesign(twice).errors).toEqual([]);
    const replaced = applyScreenTemplate(twice, 'success', { masters, replace: true }).design;
    expect(replaced.components.map((c) => c.name)).toEqual(['stateBox', 'doneButton', 'viewButton']);
  });

  test('a messy screen is fixed to a valid design', () => {
    const { design } = applyScreenTemplate(empty(), 'form', { masters });
    design.screen.title = '';
    design.components[0].style = { fontSize: 23, marginBottom: 13, color: '#dddddd' };
    const before = designCheck(design, theme);
    const fixed = applyAllDesignFixes(design, theme);
    const after = designCheck(fixed, theme);
    expect(after.score).toBeGreaterThan(before.score);
    expect(after.issues.filter((i) => i.fix)).toEqual([]);
    expect(validateDesign(fixed).errors).toEqual([]);
  });
});
