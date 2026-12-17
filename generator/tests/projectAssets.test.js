'use strict';

/**
 * Project assets in designs: an Image or a screen background names an asset ("resource:<key>"); the generated app
 * packages that WebP file and requires it; a missing asset stops the generation; the landing logo works the same way.
 */
const { validateDesign, generateProject } = require('../src');
const catalog = require('../src/catalog/componentCatalog.json');

const masters = Object.fromEntries(Object.keys(catalog.components).map((t, i) => [t, i + 1]));
const approved = Object.entries(masters).map(([t, id]) => ({ ComponentID: id, AdapterKey: t, PublishStatus: 'Published', SourceType: 'BuiltIn' }));
const WEBP = Buffer.from('UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=', 'base64'); // 1 x 1 WebP
const design = (source, background) => ({
  schemaVersion: '1.2',
  screen: { title: 'Home', routeName: 'home', isInitial: true, parameters: [], ...(background ? { background } : {}) },
  components: [{ id: 'cmp_img00001', type: 'Image', name: 'banner', props: { source, aspectRatio: '16:9' }, masterComponentId: masters.Image }],
  dataSources: [],
  workflows: [],
  variables: [],
});
const generate = (d, resources, extra = {}) =>
  generateProject({
    project: { projectId: 4, projectName: 'Assets', currentVersion: '1.0.0', expoSlug: 'assets', androidPackage: 'com.mobilecode.assets', apiBaseUrlDev: 'https://api.example.com' },
    screens: [{ screenId: 1, screenName: 'Home', status: 'Active', designVersionNo: 1, design: d }, ...(extra.screens || [])],
    approvedComponents: approved,
    resources,
  });
const file = (r, p) => (r.files.find((f) => f.path === p) || {}).content;

describe('project assets', () => {
  test('validator: an asset, an older https address, or a binding; anything else is refused', () => {
    expect(validateDesign(design('resource:home_banner')).errors).toEqual([]);
    expect(validateDesign(design('https://example.com/a.png')).errors).toEqual([]);
    expect(validateDesign(design('resource:Bad Key')).errors.map((e) => e.message)).toEqual(['Choose the picture from Project Resources (or bind it to a data source).']);
    expect(validateDesign(design(undefined, { color: '#ffffff', image: 'resource:bg_site' })).errors).toEqual([]);
    expect(validateDesign(design(undefined, { color: '#ffffff', image: 'ftp://x' })).errors.map((e) => e.message)).toEqual(['Choose the background picture from Project Resources.']);
  });

  test('the app packages the assets the screens use, and only those', () => {
    const r = generate(design('resource:home_banner', { color: '#ffffff', image: 'resource:bg_site' }), [
      { key: 'home_banner', category: 'image', width: 1280, height: 720, data: WEBP },
      { key: 'bg_site', category: 'background', width: 1080, height: 1920, data: WEBP.toString('base64') },
      { key: 'unused_icon', category: 'icon', width: 192, height: 192, data: WEBP },
    ]);
    expect(file(r, 'assets/resources/home_banner.webp')).toEqual(WEBP);
    expect(file(r, 'assets/resources/bg_site.webp')).toEqual(WEBP);
    expect(file(r, 'assets/resources/unused_icon.webp')).toBeUndefined();
    expect(file(r, 'services/resources.js')).toContain("home_banner: require('../assets/resources/home_banner.webp'),");
    expect(file(r, 'services/resources.js')).toContain("bg_site: require('../assets/resources/bg_site.webp'),");
    expect(file(r, 'services/resources.web.js')).toBeUndefined();
    expect(file(r, 'screens/home.jsx')).toMatch(/source="resource:home_banner"/);
    expect(r.manifest.assets).toEqual([
      { key: 'bg_site', category: 'background', width: 1080, height: 1920 },
      { key: 'home_banner', category: 'image', width: 1280, height: 720 },
    ]);
  });

  test('an asset that is not in Project Resources stops the generation', () => {
    let err;
    try {
      generate(design('resource:gone_logo'), []);
    } catch (e) {
      err = e;
    }
    expect(err.details).toEqual([{ field: '/screens/1/components/0/props/source', message: 'Home: the picture "gone_logo" is not in Project Resources. Ask the Project Manager to upload it, or choose another.' }]);
  });

  test('without assets the app keeps an empty list', () => {
    const r = generate(design('https://example.com/a.png'), []);
    expect(file(r, 'services/resources.js')).toContain('export const RESOURCES = {};');
    expect(r.manifest.assets).toBeUndefined();
  });
});
