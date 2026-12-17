import { CATALOG, defaultPropsFor } from '../screenDesigner/model/catalogModel';

/** Conservative capability-gated draft: never generates executable code or unknown actions. */
export function planFromPrompt(prompt, options = {}) {
  const text = String(prompt || '').trim();
  if (!text) throw new Error('Enter an application requirement.');
  if (text.length > 6000) throw new Error('Prompt exceeds 6000 characters.');
  const lower = text.toLowerCase();
  const candidates = [
    { test: /splash|landing|welcome/, title: 'Splash' },
    { test: /home|dashboard|shopping|shop|store/, title: 'Home' },
    { test: /product|catalog|item/, title: 'Products' },
    { test: /detail/, title: 'Details' },
    { test: /cart|basket/, title: 'Cart' },
    { test: /profile|account/, title: 'Profile' },
    { test: /login|sign in/, title: 'Login' },
    { test: /form|entry|registration/, title: 'Entry Form' },
  ];
  const names = [...new Set(candidates.filter((c) => c.test.test(lower)).map((c) => c.title))];
  if (!names.length) names.push('Home');
  const supported = new Set(Object.keys(CATALOG.components));
  const wanted = ['Container', 'Text', 'Image', 'Button', 'Card', 'DataGrid', 'BlinkText', 'MarqueeText'];
  const available = wanted.filter((type) => supported.has(type));
  const limitations = [];
  if (/blink|flash|pulse|animated offer/.test(lower) && !available.some((x) => /blink/i.test(x))) limitations.push('Blinking offers: no matching catalog component. Use static offer text until the project library supports animation.');
  if (/api|stored procedure|database|sql/.test(lower) && options.mockOnly) limitations.push('External data access excluded because Mock Data Only is enabled.');
  const screens = names.map((name) => {
    const components = [];
    const add = (type, overrides = {}) => {
      if (!supported.has(type)) return;
      components.push({ type, label: CATALOG.components[type].label || type, props: { ...defaultPropsFor(type), ...overrides } });
    };
    add('Text', { text: name });
    if (name === 'Home' || name === 'Products') {
      add('Text', { text: 'Featured collections' });
      if (/blink|flash|offer|discount/.test(lower)) {
        const blinkType = available.find((x) => /blink/i.test(x));
        if (blinkType) add(blinkType, { text: 'Special offer' });
      }
      add('DataGrid');
    } else if (name === 'Splash') {
      add('Image'); add('Text', { text: 'Welcome' });
    } else if (name === 'Cart') {
      add('DataGrid'); add('Button', { title: 'Checkout' });
    } else {
      add('Text', { text: `${name} content` }); add('Button');
    }
    return { name, components, events: [], mockData: options.mockOnly ? [{ id: 1, title: 'Sample item', price: 499 }] : [] };
  });
  return { prompt: text, screens, limitations, availableComponents: available, mode: 'catalog-constrained draft', generatedAt: new Date().toISOString() };
}
