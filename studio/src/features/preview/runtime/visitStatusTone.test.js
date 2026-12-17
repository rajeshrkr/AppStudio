import { describe, expect, test } from 'vitest';
import { toneFor } from '@app-template/components/StatusBadge';

describe('Status Badge auto colours for visits and deliveries', () => {
  test('visit statuses (Visitor Pass)', () => {
    expect(toneFor('Registered')).toBe('warning');
    expect(toneFor('Checked in')).toBe('info');
    expect(toneFor('With host')).toBe('info');
    expect(toneFor('In meeting')).toBe('info');
    expect(toneFor('Ready to leave')).toBe('warning');
    expect(toneFor('Checked out')).toBe('success');
  });

  test('order statuses (QuickBite); words already known keep their colour', () => {
    expect(toneFor('Order placed')).toBe('info');
    expect(toneFor('Preparing your food')).toBe('info');
    expect(toneFor('On the way')).toBe('info');
    expect(toneFor('Delivered')).toBe('success');
    expect(toneFor('Approved')).toBe('success');
    expect(toneFor('Something else')).toBe('neutral');
  });
});
