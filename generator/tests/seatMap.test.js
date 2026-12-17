'use strict';

/**
 * Increment 88: Seat Map. Layout from seat rows (classes, rows, aligned seat numbers, aisles), selection rules
 * (sold / blocked seats, max seats), value "C5,C6", validation, validator and generated code.
 */
const fs = require('fs');
const path = require('path');
const { parse } = require('@babel/parser');
const { validateDesign } = require('../src');
const { generateProject } = require('../src/generator/projectGenerator');
const { loadTemplateModule } = require('../src/shared/templateModule');
const catalog = require('../src/catalog/componentCatalog.json');

const { buildSeatLayout, toggleSeat, selectionSummary, parseSeatValue, seatState, seatFit } = loadTemplateModule('seatLayout.js');
const { validateValue, resetTargets, fieldRules } = loadTemplateModule('validation.js');
const { baseState, VALUE_INPUTS, EVENT_PROPS } = loadTemplateModule('shared/screenRules.js');

const seat = (row, no, Status = 'Available', SeatClass = 'Gold', Price = 250) => ({ SeatCode: `${row}${no}`, RowLabel: row, SeatNo: no, Status, SeatClass, Price });
const SEATS = [
  seat('A', 1, 'Available', 'Recliner', 450),
  seat('A', 2, 'Booked', 'Recliner', 450),
  seat('A', 4, 'Available', 'Recliner', 450),
  seat('C', 1),
  seat('C', 2),
  seat('C', 3, 'Blocked'),
  seat('C', 4),
  seat('B', 1),
  seat('B', 4, 'Sold'),
];

describe('Seat Map layout', () => {
  test('classes and rows in procedure order, seat numbers aligned with gaps and aisles', () => {
    const l = buildSeatLayout(SEATS, {}, '2');
    expect(l.classes.map((c) => [c.name, c.price])).toEqual([['Recliner', 450], ['Gold', 250]]);
    expect(l.classes[1].rows.map((r) => r.label)).toEqual(['C', 'B']);
    const a = l.classes[0].rows[0].slots;
    expect(a.map((s) => (s.seat ? s.seat.code : null))).toEqual(['A1', 'A2', null, 'A4']);
    expect(a.map((s) => s.aisle)).toEqual([false, true, false, false]);
    expect(l.seats.get('B4').state).toBe('booked');
    expect(l.seats.get('C3').state).toBe('blocked');
  });

  test('status words', () => {
    expect(['Available', 'free', '', 'A'].map(seatState)).toEqual(['available', 'available', 'available', 'available']);
    expect(['Booked', 'SOLD', 'Held', 'reserved'].map(seatState)).toEqual(['booked', 'booked', 'booked', 'booked']);
    expect(['Blocked', 'Broken', 'X'].map(seatState)).toEqual(['blocked', 'blocked', 'blocked']);
  });

  test('selection: sold and blocked seats never toggle; max seats; summary with total', () => {
    const l = buildSeatLayout(SEATS);
    expect(toggleSeat(l, [], 'A2', 6)).toEqual({ next: [], refused: 'booked' });
    expect(toggleSeat(l, [], 'C3', 6)).toEqual({ next: [], refused: 'blocked' });
    expect(toggleSeat(l, ['C1'], 'C2', 2)).toEqual({ next: ['C1', 'C2'] });
    expect(toggleSeat(l, ['C1', 'C2'], 'C4', 2)).toEqual({ next: ['C1', 'C2'], refused: 'max' });
    expect(toggleSeat(l, ['C1', 'C2'], 'C1', 2)).toEqual({ next: ['C2'] });
    expect(selectionSummary(l, ['A1', 'C1', 'ZZ'])).toMatchObject({ count: 2, total: 700, codes: ['A1', 'C1'] });
    expect(parseSeatValue(' C5, C6,,C5 ')).toEqual(['C5', 'C6']);
  });

  test('seat size fits the width: 14 seats + 2 aisles on a phone, larger on a tablet, never below 15 px', () => {
    const wide = Array.from({ length: 14 }, (_, i) => seat('H', i + 1));
    const l = buildSeatLayout(wide, {}, '4,10');
    const used = (f) => 2 * f.label + 16 + 14 * (f.seat + 2 * f.gap) + 2 * f.aisle;
    [300, 310, 330, 360, 400].forEach((w) => {
      const f = seatFit(l, w);
      expect(f.seat).toBeGreaterThanOrEqual(15);
      expect(used(f)).toBeLessThanOrEqual(w);
    });
    expect(seatFit(l, 900).seat).toBe(32);
    expect(seatFit(l, 100).seat).toBe(15);
  });

  test('other field names and bad rows', () => {
    const l = buildSeatLayout([{ code: 'L1', r: 'L', n: 1, s: 'Available' }, { r: 'L', n: 'x' }, null], { seat: 'code', row: 'r', no: 'n', status: 's' });
    expect([...l.seats.keys()]).toEqual(['L1']);
    expect(buildSeatLayout({ items: [] }).classes).toEqual([]);
  });
});

describe('Seat Map in the app and the validator', () => {
  test('catalog, component file, state, value wiring, required and max checks, reset', () => {
    expect(catalog.components.SeatMap).toMatchObject({ input: true, generated: true, group: 'Advanced Components' });
    expect(fs.existsSync(path.join(__dirname, '../app-template/components/SeatMap.jsx'))).toBe(true);
    expect(baseState({ type: 'SeatMap', props: {} })).toEqual({ value: '', error: null });
    expect(VALUE_INPUTS.SeatMap).toBe('onChange');
    expect(EVENT_PROPS.SeatMap).toEqual({ onChange: null });
    const entry = { type: 'SeatMap', label: 'Seats', rules: { required: true, maxSelections: 2 } };
    expect(validateValue(entry, '')).toBe('Seats is required.');
    expect(validateValue(entry, 'C1,C2,C3')).toBe('Select at most 2 seats.');
    expect(validateValue(entry, 'C1,C2')).toBeNull();
    const d = { components: [{ id: 'cmp_seats001', type: 'SeatMap', name: 'seatPicker', props: { label: 'Seats', required: true } }] };
    expect(resetTargets(fieldRules(d), null)).toEqual([{ id: 'cmp_seats001', value: '' }]);
  });

  const design = (props = {}) => ({
    schemaVersion: '1.2',
    screen: { title: 'Seats', routeName: 'seats', isInitial: true, parameters: [], events: { onLoad: null, onFocus: null } },
    variables: [],
    dataSources: [],
    components: [
      {
        id: 'cmp_seats001',
        type: 'SeatMap',
        name: 'seatPicker',
        props: { label: 'Select seats', required: true, seats: { source: 'static', items: SEATS }, aisleAfter: '2', maxSelections: 4, ...props },
      },
    ],
    workflows: [],
  });

  test('valid design; aisle text is checked', () => {
    expect(validateDesign(design()).errors).toEqual([]);
    expect(validateDesign(design({ aisleAfter: 'after 4' })).errors.map((e) => e.message)).toContain('Aisle after must be seat numbers separated by commas, e.g. 4,10.');
  });

  test('generated screen imports and wires the Seat Map', () => {
    const d = design();
    d.components[0].masterComponentId = 99;
    const r = generateProject({
      project: { projectId: 86, projectName: 'Seats', currentVersion: '1.0.0', expoSlug: 'seats', androidPackage: 'com.mobilecode.seats', apiBaseUrlDev: 'https://api.example.com', deviceSettings: { permissions: {} } },
      screens: [{ screenId: 1, screenName: 'Seats', status: 'Active', designVersionNo: 1, design: d }],
      gateway: { operations: [] },
      approvedComponents: [{ ComponentID: 99, AdapterKey: 'SeatMap', PublishStatus: 'Published', SourceType: 'BuiltIn' }],
    });
    const screen = r.files.find((f) => f.path === 'screens/seats.jsx');
    expect(screen).toBeDefined();
    expect(screen.content).toMatch(/import SeatMap from/);
    expect(screen.content).toMatch(/<SeatMap/);
    expect(() => parse(screen.content, { sourceType: 'module', plugins: ['jsx'] })).not.toThrow();
    expect(r.files.some((f) => f.path === 'components/SeatMap.jsx')).toBe(true);
    expect(r.files.some((f) => f.path === 'services/seatLayout.js')).toBe(true);
  });
});
