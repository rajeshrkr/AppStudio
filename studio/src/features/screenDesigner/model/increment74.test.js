import { describe, expect, test } from 'vitest';
import { formatNumber, parseNumber } from '@app-template/components/NumberInput';
import { toneFor } from '@app-template/components/StatusBadge';
import { signatureSvg } from '@app-template/components/SignaturePad';
import { parseLocation } from '@app-template/components/LocationCaptureView';
import { canPlace, createNode, insertNode, insertionPoint, setTabs } from './treeOps';
import { slotNamesFor } from './catalogModel';
import { bindableProperties } from './dataSourceOps';

const empty = () => ({ schemaVersion: '1.2', screen: { title: 'S', routeName: 's' }, components: [], dataSources: [], workflows: [], variables: [] });

describe('Increment 74 component helpers (shared with generated apps)', () => {
  test('Number / Currency formatting and parsing', () => {
    expect(formatNumber(1234567.5)).toBe('12,34,567.50');
    expect(formatNumber(1234567.5, { grouping: 'international', decimals: 1 })).toBe('1,234,567.5');
    expect(formatNumber(-1500, { decimals: 0, grouping: 'none' })).toBe('-1500');
    expect(formatNumber(null)).toBe('');
    expect(parseNumber('12,34,567.50')).toBe(1234567.5);
    expect(parseNumber('₹ 1,200')).toBe(1200);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('-')).toBeNull();
  });

  test('Status Badge picks a colour from the status word', () => {
    expect(toneFor('Approved')).toBe('success');
    expect(toneFor('PENDING')).toBe('warning');
    expect(toneFor('Rejected')).toBe('danger');
    expect(toneFor('In Progress')).toBe('info');
    expect(toneFor('Something else')).toBe('neutral');
    expect(toneFor('Approved', 'danger')).toBe('danger');
  });

  test('Signature is saved as SVG text; nothing drawn is empty', () => {
    expect(signatureSvg([], 300, 160, '#000', 2)).toBe('');
    const svg = signatureSvg(
      [
        [
          [1, 2],
          [10.04, 20],
        ],
      ],
      300,
      160,
      '#0f2547',
      2,
    );
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="300" height="160"/);
    expect(svg).toContain('<path d="M1,2 L10,20"/>');
    expect(svg).toContain('stroke="#0f2547"');
  });

  test('Location value is "latitude,longitude"', () => {
    expect(parseLocation('12.971599,77.594566')).toEqual({ latitude: 12.971599, longitude: 77.594566 });
    expect(parseLocation('')).toBeNull();
    expect(parseLocation('abc')).toBeNull();
  });
});

describe('Increment 74 designer rules', () => {
  test('Step Wizard: one drop area per step; renaming steps keeps the content', () => {
    let d = empty();
    const wizard = createNode(d, 'StepWizard');
    d = insertNode(d, { parentId: null, slot: null }, 0, wizard);
    expect(slotNamesFor(wizard)).toEqual(['step_one', 'step_two']);
    const box = createNode(d, 'NumberInput');
    d = insertNode(d, { parentId: wizard.id, slot: 'step_two' }, 0, box);
    d = setTabs(d, wizard.id, [{ id: 'step_one', title: 'Details' }], 'steps');
    const w = d.components[0];
    expect(w.props.steps).toEqual([{ id: 'step_one', title: 'Details' }]);
    expect(w.props.tabs).toBeUndefined();
    expect(w.slots.step_one.map((n) => n.id)).toEqual([box.id]);
    expect(insertionPoint(d, w.id, { [w.id]: 'step_one' }).ref).toEqual({ parentId: w.id, slot: 'step_one' });
  });

  test('a Step Wizard cannot go inside a Step Wizard; a Collapsible Section takes children', () => {
    let d = empty();
    const wizard = createNode(d, 'StepWizard');
    d = insertNode(d, { parentId: null, slot: null }, 0, wizard);
    expect(canPlace(d, createNode(d, 'StepWizard'), { parentId: wizard.id, slot: 'step_one' }).ok).toBe(false);
    const section = createNode(d, 'Accordion');
    d = insertNode(d, { parentId: wizard.id, slot: 'step_one' }, 0, section);
    expect(canPlace(d, createNode(d, 'SignaturePad'), { parentId: section.id, slot: null }).ok).toBe(true);
  });

  test('data sources can fill the new data components', () => {
    expect(bindableProperties('CardList')).toEqual(['rows']);
    expect(bindableProperties('Workflow')).toEqual(['rows']);
    expect(bindableProperties('ChipSelect')).toEqual(['items', 'value']);
    expect(bindableProperties('StatusBadge')).toEqual(['value']);
  });
});
