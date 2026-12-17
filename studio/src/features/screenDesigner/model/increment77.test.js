import { describe, expect, test } from 'vitest';
import { backgroundCss, backgroundErrors, decorationShapes, resolveBackground } from '@app-template/services/screenBackground';
import { splitStyle } from '@app-template/services/runtime';

describe('Screen background (shared by app, Preview and canvas)', () => {
  test('resolves colour, gradient, decoration and image; nothing set = null', () => {
    expect(resolveBackground({})).toBeNull();
    expect(resolveBackground({ color: 'red' })).toBeNull();
    const r = resolveBackground({ color: '#ffffff', gradientTo: '#e3f2fd', gradientDirection: 'diagonal', decoration: 'circlesTop', image: 'https://x.example.com/a.png', imageOpacity: 0.5 });
    expect(r.gradient).toEqual({ from: '#ffffff', to: '#e3f2fd', x1: 0, y1: 0, x2: 1, y2: 1 });
    expect(r.decoration.anchor).toBe('top');
    expect(r.decoration.circles).toHaveLength(2);
    expect(r.image).toEqual({ uri: 'https://x.example.com/a.png', resourceKey: null, mode: 'cover', opacity: 0.5 });
    // A project asset: the app packages it; the canvas gets its URL from the Studio.
    expect(resolveBackground({ image: 'resource:bg_site' }).image).toEqual({ uri: null, resourceKey: 'bg_site', mode: 'cover', opacity: 1 });
    expect(resolveBackground({ image: 'http://insecure.example.com/a.png' })).toBeNull();
  });

  test('decoration colours are used; bottom and wave presets', () => {
    expect(decorationShapes('circlesTop', '#111111', '#222222').circles.map((c) => c.color)).toEqual(['#222222', '#111111']);
    expect(decorationShapes('circlesBottom').anchor).toBe('bottom');
    expect(decorationShapes('waveTop').paths).toHaveLength(2);
    expect(decorationShapes('none')).toBeNull();
  });

  test('designer canvas CSS and validation messages', () => {
    expect(backgroundCss({ color: '#ffffff', gradientTo: '#000000' })).toEqual({ background: 'linear-gradient(180deg, #ffffff, #000000), #ffffff' });
    expect(backgroundCss({})).toEqual({});
    expect(backgroundCss({ color: '#ffffff', image: 'resource:bg_site' }, (k) => `blob:studio/${k}`)).toEqual({ background: 'url("blob:studio/bg_site") center / cover no-repeat, #ffffff' });
    expect(backgroundCss({ color: '#ffffff', image: 'resource:bg_site' })).toEqual({ background: '#ffffff' });
    expect(backgroundErrors({ color: '#fff' }).map((e) => e.path)).toEqual(['/color']);
    expect(backgroundErrors({ color: '#ffffff', decoration: 'waveTop' })).toEqual([]);
  });

  test('placeholder colour is not passed on as a React Native style', () => {
    expect(splitStyle({ color: '#fff', placeholderColor: '#eee', borderRadius: 999 })).toEqual({ container: { borderRadius: 999 }, text: { color: '#fff' }, placeholderColor: '#eee' });
  });
});
