import { describe, expect, test } from 'vitest';
import { linkUrl, runAction } from '@app-template/services/actions';
import { addStep, createWorkflow, stepSummary } from './workflowOps';

/** Open link step: the link it builds (same code in the app and Preview), the step itself, the designer summary. */
describe('Open link', () => {
  test('call, SMS, WhatsApp (country code for 10 digits), e-mail, map, web', () => {
    expect(linkUrl('call', '+91 98400-12345')).toBe('tel:+919840012345');
    expect(linkUrl('upi', 'shop@okhdfc', { payeeName: 'BuildMate Store', amount: '250', message: 'Order 1001' })).toBe('upi://pay?pa=shop%40okhdfc&pn=BuildMate%20Store&am=250.00&cu=INR&tn=Order%201001');
    expect(linkUrl('upi', 'shop@okhdfc')).toBe('upi://pay?pa=shop%40okhdfc&cu=INR');
    expect(() => linkUrl('upi', '9840012345')).toThrow('No valid UPI ID');
    expect(() => linkUrl('upi', 'shop@okhdfc', { amount: '-5' })).toThrow('between 0.01');
    expect(linkUrl('sms', '9840012345', { message: 'Hi & bye' })).toBe('sms:9840012345?body=Hi%20%26%20bye');
    expect(linkUrl('whatsapp', '98400 12345', { message: 'Hello' })).toBe('https://wa.me/919840012345?text=Hello');
    expect(linkUrl('whatsapp', '9840012345', { countryCode: '971' })).toBe('https://wa.me/9719840012345');
    expect(linkUrl('whatsapp', '+919840012345')).toBe('https://wa.me/919840012345');
    expect(linkUrl('email', 'help@example.com', { subject: 'Claim', message: 'Ref 12' })).toBe('mailto:help@example.com?subject=Claim&body=Ref%2012');
    expect(linkUrl('map', 'Madurai Plant 2')).toBe('https://www.google.com/maps/search/?api=1&query=Madurai%20Plant%202');
    expect(linkUrl('web', 'https://example.com/terms')).toBe('https://example.com/terms');
  });

  test('values that cannot be used are refused', () => {
    expect(() => linkUrl('call', '')).toThrow('No phone number to open.');
    expect(() => linkUrl('web', 'javascript:alert(1)')).toThrow('The web address must start with https://');
    expect(() => linkUrl('email', 'not-an-address')).toThrow('No valid e-mail address to open.');
    expect(() => linkUrl('fax', '1')).toThrow('Unknown link type "fax".');
  });

  test('the step opens the link through the host; a failure goes to On error with the reason', async () => {
    const opened = [];
    const host = { openUrl: async (url) => opened.push(url), readByName: () => null, read: () => '9840012345' };
    expect(await runAction('OpenLink', { kind: 'call', target: { type: 'component', id: 'cmp_hmengm01', property: 'value' } }, { host })).toBe('next');
    expect(opened).toEqual(['tel:9840012345']);
    const ctx = { host: { openUrl: async () => { throw new Error('WhatsApp could not be opened.'); }, trace: () => {} } };
    expect(await runAction('OpenLink', { kind: 'whatsapp', target: '9840012345' }, ctx)).toBe('onError');
    expect(ctx.lastError.message).toBe('WhatsApp could not be opened.');
  });

  test('designer: new step and its summary', () => {
    let design = { screen: { routeName: 'home' }, components: [], dataSources: [], workflows: [], variables: [] };
    const created = createWorkflow(design, 'Contact');
    design = created.design;
    design = addStep(design, created.workflowId, 'OpenLink').design;
    const step = design.workflows[0].nodes[0];
    expect(step.args).toEqual({ kind: 'call', target: '' });
    expect(stepSummary({ ...step, args: { kind: 'whatsapp', target: '9840012345' } }, { components: [] })).toBe('WhatsApp: "9840012345"');
  });
});
