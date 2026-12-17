import { describe, expect, test } from 'vitest';
import { applyAllDesignFixes, applyDesignFix, contrastRatio, designCheck, isOnScale, snapTo, SPACING, stepLabel } from '@app-template/shared/designSystem';
import { buildTheme } from '@app-template/services/appTheme';

const theme = buildTheme(null);
const design = (components, title = 'Orders') => ({ schemaVersion: '1.2', screen: { title, routeName: 'order-list' }, components, workflows: [], dataSources: [], variables: [] });
const btn = (id, variant = 'primary', extra = {}) => ({ id, type: 'Button', name: id, props: { text: 'Go', variant }, ...extra });

describe('design system scales', () => {
  test('snap and labels', () => {
    expect(snapTo(SPACING, 13)).toBe(12);
    expect(snapTo(SPACING, 14)).toBe(12);
    expect(snapTo(SPACING, 15)).toBe(16);
    expect(snapTo(SPACING, 100)).toBe(64);
    expect(isOnScale('marginTop', 16)).toBe(true);
    expect(isOnScale('marginTop', 15)).toBe(false);
    expect(isOnScale('height', 15)).toBe(true);
    expect(stepLabel('fontSize', 15)).toBe('Body (15)');
    expect(stepLabel('borderRadius', 999)).toBe('Pill (999)');
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 0);
  });
});

describe('design check', () => {
  test('a clean screen scores 100', () => {
    expect(designCheck(design([btn('a')]), theme)).toMatchObject({ score: 100, grade: 'Excellent', issues: [] });
  });

  test('finds the common problems', () => {
    const d = design(
      [
        btn('b1'),
        btn('b2'),
        btn('b3', 'primary', { style: { height: 32 } }),
        { id: 't1', type: 'Text', name: 'faint', props: { text: 'x' }, style: { color: '#eeeeee', fontSize: 9, marginTop: 13 } },
        { id: 'l1', type: 'CardList', name: 'orders', props: { emptyText: '' } },
        { id: 'i1', type: 'Image', name: 'heroImage', props: {} },
        ...['#123456', '#654321', '#abcdef', '#fedcba'].map((c, i) => ({ id: `c${i}`, type: 'Container', name: `c${i}`, props: {}, style: { backgroundColor: c } })),
      ],
      '',
    );
    const r = designCheck(d, theme);
    const codes = r.issues.map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(['screen-title', 'contrast', 'tiny-text', 'touch-target', 'off-scale', 'many-primary', 'list-empty', 'image-alt', 'accent-colors']));
    expect(r.score).toBeLessThan(50);
    expect(r.grade).toBe('Needs work');

    const one = applyDesignFix(d, r.issues.find((i) => i.code === 'many-primary'), theme);
    expect(one.components.slice(0, 3).map((b) => b.props.variant)).toEqual(['primary', 'secondary', 'secondary']);
    expect(d.components[1].props.variant).toBe('primary'); // pure

    const fixed = applyAllDesignFixes(d, theme);
    expect(fixed.screen.title).toBe('Order list');
    expect(fixed.components[3].style).toMatchObject({ fontSize: 12, marginTop: 12 });
    expect(contrastRatio(fixed.components[3].style.color, theme.colors.surface)).toBeGreaterThanOrEqual(4.5);
    expect(fixed.components[2].style.height).toBe(44);
    expect(fixed.components[4].props.emptyText).toBeTruthy();
    expect(fixed.components[5].props.alt).toBe('Hero Image');
    const after = designCheck(fixed, theme);
    expect(after.issues.map((i) => i.code)).toEqual(['accent-colors']);
  });

  test('nested slots and children are checked', () => {
    const d = design([{ id: 'w', type: 'Columns', name: 'cols', props: { count: 2 }, slots: { col1: [{ id: 'x', type: 'Text', name: 'x', props: { text: 'a' }, style: { paddingVertical: 7 } }], col2: [] } }]);
    expect(designCheck(d, theme).issues[0]).toMatchObject({ code: 'off-scale', nodeId: 'x', field: '/components/0/slots/col1/0/style/paddingVertical' });
  });
});
