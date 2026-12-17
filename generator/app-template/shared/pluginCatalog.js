/**
 * Plugins (Data > Plugins): device features from Expo packages that a workflow step ("Call plugin") can use, the way
 * OutSystems uses plugins from the Forge. The list is fixed here, written and checked by the Studio team, so only
 * known packages (versions matching Expo SDK 58) and known permissions go into an APK. A Project Manager turns a
 * plugin on for a project; developers call its methods from any event; the generator adds the package, its app.json
 * settings and the adapter (services/plugins/<key>.js) only when a screen calls it.
 *
 * Shared by the Studio, the server, the validator and the generator (no imports).
 *
 * Plugin:  label, icon, description, packages { name: version }, docs, settings[] (Plugins screen), methods{}.
 * Method:  label, help, inputs[] (step settings), outputs[] (fields of the result variable).
 * Input:   key, label, type ('boolean' | 'select' | 'number' | 'value'), default, options [{ value, label }], min, max,
 *          help, when, required. A 'value' input is a screen value (text, a component, a variable, a formula), kept in
 *          the step's "values" and worked out when the step runs; the others are fixed settings in "inputs".
 * Setting: key, label, default, maxLength, help (text the phone shows when it asks for a permission).
 */
export const PLUGIN_KEY = /^[a-z][a-zA-Z0-9]{1,39}$/;

const PICTURE_INPUTS = [
  { key: 'maxSize', label: 'Largest side (px)', type: 'number', default: 1280, min: 320, max: 4096, help: 'Bigger photos are made smaller, so they upload fast over mobile data.' },
  {
    key: 'quality',
    label: 'Quality',
    type: 'select',
    default: 'medium',
    options: [
      { value: 'low', label: 'Low (smallest file)' },
      { value: 'medium', label: 'Medium' },
      { value: 'high', label: 'High' },
    ],
  },
  { key: 'allowsEditing', label: 'Let the user crop the picture', type: 'boolean', default: false },
  {
    key: 'aspect',
    label: 'Crop shape',
    type: 'select',
    default: 'free',
    when: 'allowsEditing',
    options: [
      { value: 'free', label: 'Free' },
      { value: '1:1', label: 'Square (1:1)' },
      { value: '4:3', label: '4:3' },
      { value: '16:9', label: '16:9' },
    ],
  },
  {
    key: 'includeBase64',
    label: 'Include the picture as base64 text',
    type: 'boolean',
    default: false,
    help: 'Needed to send the picture to a stored procedure (e.g. an NVARCHAR(MAX) parameter). Keep "Largest side" small.',
  },
];

const PICTURE_OUTPUTS = [
  { key: 'uri', label: 'Picture on the phone (for an Image component)' },
  { key: 'fileName', label: 'File name' },
  { key: 'mimeType', label: 'Type, e.g. image/jpeg' },
  { key: 'width', label: 'Width (px)' },
  { key: 'height', label: 'Height (px)' },
  { key: 'size', label: 'Size (bytes)' },
  { key: 'base64', label: 'Picture as base64 text (when switched on)' },
];

const OK = [{ key: 'ok', label: 'true when done' }];
const LANGUAGES = [
  { value: 'en-IN', label: 'English (India)' },
  { value: 'hi-IN', label: 'Hindi' },
  { value: 'ta-IN', label: 'Tamil' },
  { value: 'te-IN', label: 'Telugu' },
  { value: 'kn-IN', label: 'Kannada' },
  { value: 'ml-IN', label: 'Malayalam' },
  { value: 'mr-IN', label: 'Marathi' },
  { value: 'bn-IN', label: 'Bengali' },
  { value: 'gu-IN', label: 'Gujarati' },
];

export const PLUGINS = {
  imagePicker: {
    label: 'Image Picker',
    icon: 'bi-camera',
    group: 'Files & media',
    description: 'Take a photo with the camera or choose pictures from the gallery, from any button or event.',
    packages: { 'expo-image-picker': '~58.0.10', 'expo-image-manipulator': '~58.0.16' },
    docs: 'https://docs.expo.dev/versions/latest/sdk/imagepicker/',
    settings: [
      { key: 'cameraPermission', label: 'Camera permission message', default: 'Allow $(PRODUCT_NAME) to take photos.', maxLength: 200 },
      { key: 'photosPermission', label: 'Photos permission message', default: 'Allow $(PRODUCT_NAME) to attach photos from your gallery.', maxLength: 200 },
    ],
    methods: {
      takePhoto: {
        label: 'Take photo',
        help: 'Opens the camera. The photo goes to the result variable; cancelling goes to On error without a message.',
        inputs: PICTURE_INPUTS,
        outputs: PICTURE_OUTPUTS,
      },
      pickImage: {
        label: 'Choose from gallery',
        help: 'Opens the gallery. With "several pictures" the result also has "files" (a list with the same fields).',
        inputs: [
          ...PICTURE_INPUTS,
          { key: 'multiple', label: 'Allow several pictures', type: 'boolean', default: false },
          { key: 'selectionLimit', label: 'At most', type: 'number', default: 5, min: 1, max: 20, when: 'multiple' },
        ],
        outputs: [...PICTURE_OUTPUTS, { key: 'files', label: 'All chosen pictures (with "several pictures")' }],
      },
    },
  },
  documentPicker: {
    label: 'Document Picker',
    icon: 'bi-file-earmark-arrow-up',
    group: 'Files & media',
    description: 'Choose a PDF, Office file or any document from the phone, e.g. a quotation or a signed form.',
    packages: { 'expo-document-picker': '~58.0.5' },
    docs: 'https://docs.expo.dev/versions/latest/sdk/document-picker/',
    settings: [],
    methods: {
      pickDocument: {
        label: 'Choose document',
        help: 'Opens the phone\'s file chooser. Cancelling goes to On error without a message.',
        inputs: [
          {
            key: 'types',
            label: 'File types',
            type: 'select',
            default: 'pdf',
            options: [
              { value: 'pdf', label: 'PDF' },
              { value: 'images', label: 'Pictures' },
              { value: 'office', label: 'PDF, Word, Excel' },
              { value: 'any', label: 'Any file' },
            ],
          },
          { key: 'maxSizeMb', label: 'Largest file (MB)', type: 'number', default: 5, min: 1, max: 20 },
          { key: 'includeBase64', label: 'Include the file as base64 text', type: 'boolean', default: false, help: 'To send it to a stored procedure. Keep files small (a few MB at most).' },
          { key: 'multiple', label: 'Allow several files', type: 'boolean', default: false },
          { key: 'selectionLimit', label: 'At most', type: 'number', default: 5, min: 1, max: 20, when: 'multiple' },
        ],
        outputs: [
          { key: 'uri', label: 'File on the phone' },
          { key: 'fileName', label: 'File name' },
          { key: 'mimeType', label: 'Type, e.g. application/pdf' },
          { key: 'size', label: 'Size (bytes)' },
          { key: 'base64', label: 'File as base64 text (when switched on)' },
          { key: 'files', label: 'All chosen files (with "several files")' },
        ],
      },
    },
  },
  pdf: {
    label: 'PDF, Print & Share',
    icon: 'bi-filetype-pdf',
    group: 'Files & media',
    description: 'Make a PDF from HTML (receipt, voucher, payslip), print it, or share a file on WhatsApp, e-mail and other apps.',
    packages: { 'expo-print': '~58.0.9', 'expo-sharing': '~58.0.23' },
    docs: 'https://docs.expo.dev/versions/latest/sdk/print/',
    settings: [],
    methods: {
      createPdf: {
        label: 'Make PDF',
        help: 'Makes a PDF file on the phone from HTML (A4). Build the HTML with a formula from screen values.',
        inputs: [
          { key: 'html', label: 'HTML', type: 'value', required: true, help: "e.g. '<h2>Receipt</h2><p>Points: ' + vars.points + '</p>'" },
          { key: 'includeBase64', label: 'Include the PDF as base64 text', type: 'boolean', default: false, help: 'To store it with a stored procedure.' },
        ],
        outputs: [
          { key: 'uri', label: 'PDF on the phone (for Share file)' },
          { key: 'fileName', label: 'File name' },
          { key: 'mimeType', label: 'application/pdf' },
          { key: 'pages', label: 'Number of pages' },
          { key: 'base64', label: 'PDF as base64 text (when switched on)' },
        ],
      },
      print: {
        label: 'Print',
        help: 'Opens the phone\'s print screen for the HTML (or a PDF address).',
        inputs: [{ key: 'html', label: 'HTML (or PDF address)', type: 'value', required: true }],
        outputs: OK,
      },
      shareFile: {
        label: 'Share file',
        help: 'Opens the phone\'s share sheet (WhatsApp, e-mail, Drive, …) for a file on the phone, e.g. a PDF made above or a photo.',
        inputs: [
          { key: 'uri', label: 'File', type: 'value', required: true, help: 'e.g. vars.receipt.uri' },
          { key: 'title', label: 'Title (optional)', type: 'value' },
        ],
        outputs: OK,
      },
    },
  },
  gallery: {
    label: 'Save to Gallery',
    icon: 'bi-images',
    group: 'Files & media',
    description: 'Save a picture made or taken in the app (photo, QR code screenshot) to the phone\'s gallery.',
    packages: { 'expo-media-library': '~58.0.14' },
    docs: 'https://docs.expo.dev/versions/latest/sdk/media-library/',
    settings: [{ key: 'savePhotosPermission', label: 'Save photos permission message', default: 'Allow $(PRODUCT_NAME) to save pictures to your gallery.', maxLength: 200 }],
    methods: {
      savePicture: {
        label: 'Save picture',
        help: 'Saves a picture that is on the phone (e.g. vars.photo.uri) to the gallery.',
        inputs: [{ key: 'uri', label: 'Picture', type: 'value', required: true }],
        outputs: OK,
      },
    },
  },
  contacts: {
    label: 'Contacts',
    icon: 'bi-person-lines-fill',
    group: 'People & security',
    description: 'Let the user choose a contact from the phone book, e.g. to transfer points or refer a customer.',
    packages: { 'expo-contacts': '~58.0.11' },
    docs: 'https://docs.expo.dev/versions/latest/sdk/contacts/',
    settings: [{ key: 'contactsPermission', label: 'Contacts permission message', default: 'Allow $(PRODUCT_NAME) to choose a contact.', maxLength: 200 }],
    methods: {
      pickContact: {
        label: 'Choose contact',
        help: 'Opens the phone book. Only the chosen contact is read; nothing is uploaded unless a later step sends it.',
        inputs: [],
        outputs: [
          { key: 'name', label: 'Name' },
          { key: 'phone', label: 'First phone number (digits, with + if present)' },
          { key: 'mobile10', label: 'Last 10 digits of that number' },
          { key: 'phones', label: 'All numbers [{ label, number }]' },
          { key: 'email', label: 'First e-mail address' },
        ],
      },
    },
  },
  biometrics: {
    label: 'Biometric Check',
    icon: 'bi-fingerprint',
    group: 'People & security',
    description: 'Ask for the fingerprint or face (or the phone PIN) before a sensitive action: redeem, approve, pay.',
    packages: { 'expo-local-authentication': '~58.0.3' },
    docs: 'https://docs.expo.dev/versions/latest/sdk/local-authentication/',
    settings: [{ key: 'faceIDPermission', label: 'Face ID message (iPhone)', default: 'Allow $(PRODUCT_NAME) to confirm it is you with Face ID.', maxLength: 200 }],
    methods: {
      verify: {
        label: 'Confirm it is you',
        help: 'Then = confirmed. Cancelled → On error without a message; failed or not set up → On error with the reason.',
        inputs: [
          { key: 'promptMessage', label: 'Message', type: 'value', help: "Default: 'Confirm it is you'" },
          { key: 'allowPin', label: 'Allow the phone PIN / pattern instead', type: 'boolean', default: true },
        ],
        outputs: [{ key: 'ok', label: 'true when confirmed' }],
      },
      status: {
        label: 'Check if available',
        help: 'Whether this phone has a fingerprint / face sensor and one is set up.',
        inputs: [],
        outputs: [
          { key: 'available', label: 'The phone has a sensor' },
          { key: 'enrolled', label: 'A fingerprint or face is set up' },
        ],
      },
    },
  },
  screenProtect: {
    label: 'Block Screenshots',
    icon: 'bi-shield-lock',
    group: 'People & security',
    description: 'Stop screenshots and screen recording while sensitive data is shown (salary, wallet, ERP reports).',
    packages: { 'expo-screen-capture': '~58.0.6' },
    docs: 'https://docs.expo.dev/versions/latest/sdk/screen-capture/',
    settings: [],
    methods: {
      block: { label: 'Block screenshots', help: 'Use on the screen\'s "opens" event. Stays on until "Allow screenshots".', inputs: [], outputs: OK },
      allow: { label: 'Allow screenshots', help: 'Use when leaving the screen.', inputs: [], outputs: OK },
    },
  },
  deviceInfo: {
    label: 'Device Info',
    icon: 'bi-phone',
    group: 'Device',
    description: 'Phone model, Android version, app version and the device ID, e.g. for device binding or support logs.',
    packages: { 'expo-device': '~58.0.5', 'expo-application': '~58.1.2' },
    docs: 'https://docs.expo.dev/versions/latest/sdk/device/',
    settings: [],
    methods: {
      getInfo: {
        label: 'Read device info',
        help: 'No permission needed.',
        inputs: [],
        outputs: [
          { key: 'brand', label: 'Brand, e.g. samsung' },
          { key: 'model', label: 'Model, e.g. Galaxy A54' },
          { key: 'osName', label: 'Android / iOS' },
          { key: 'osVersion', label: 'OS version' },
          { key: 'appVersion', label: 'App version' },
          { key: 'buildNumber', label: 'App build number' },
          { key: 'deviceId', label: 'Device ID (Android ID; changes after a factory reset)' },
        ],
      },
    },
  },
  network: {
    label: 'Network Status',
    icon: 'bi-wifi',
    group: 'Device',
    description: 'Check the phone is online before calling the server, with a clear "No internet" message.',
    packages: { 'expo-network': '~58.0.5' },
    docs: 'https://docs.expo.dev/versions/latest/sdk/network/',
    settings: [],
    methods: {
      requireOnline: {
        label: 'Continue only when online',
        help: 'Then = online; offline → On error with the message.',
        inputs: [{ key: 'message', label: 'Message when offline', type: 'value', help: "Default: 'No internet connection. Check mobile data or Wi-Fi and try again.'" }],
        outputs: [{ key: 'online', label: 'true' }, { key: 'type', label: 'WIFI, CELLULAR, …' }],
      },
      getStatus: {
        label: 'Read network status',
        help: 'Always continues; use a Condition on the result.',
        inputs: [],
        outputs: [{ key: 'online', label: 'true / false' }, { key: 'type', label: 'WIFI, CELLULAR, NONE, …' }],
      },
    },
  },
  clipboard: {
    label: 'Clipboard',
    icon: 'bi-clipboard',
    group: 'Device',
    description: 'Copy a coupon code, reference number or link; or read what the user copied.',
    packages: { 'expo-clipboard': '~58.0.4' },
    docs: 'https://docs.expo.dev/versions/latest/sdk/clipboard/',
    settings: [],
    methods: {
      copy: { label: 'Copy text', help: 'Add a Show message step after it, e.g. "Copied".', inputs: [{ key: 'text', label: 'Text', type: 'value', required: true }], outputs: OK },
      paste: { label: 'Read copied text', help: '', inputs: [], outputs: [{ key: 'text', label: 'The copied text' }] },
    },
  },
  haptics: {
    label: 'Vibration',
    icon: 'bi-phone-vibrate',
    group: 'Device',
    description: 'A short vibration as feedback, e.g. when a coupon scan succeeds or fails.',
    packages: { 'expo-haptics': '~58.0.8' },
    docs: 'https://docs.expo.dev/versions/latest/sdk/haptics/',
    settings: [],
    methods: {
      vibrate: {
        label: 'Vibrate',
        help: '',
        inputs: [
          {
            key: 'kind',
            label: 'Kind',
            type: 'select',
            default: 'success',
            options: [
              { value: 'success', label: 'Success' },
              { value: 'warning', label: 'Warning' },
              { value: 'error', label: 'Error' },
              { value: 'light', label: 'Light tap' },
              { value: 'medium', label: 'Medium tap' },
              { value: 'heavy', label: 'Heavy tap' },
            ],
          },
        ],
        outputs: OK,
      },
    },
  },
  keepAwake: {
    label: 'Keep Screen On',
    icon: 'bi-brightness-high',
    group: 'Device',
    description: 'Keep the screen on while a screen is open (trip tracking, a long form) and full brightness for showing a QR code.',
    packages: { 'expo-keep-awake': '~58.0.4', 'expo-brightness': '~58.0.3' },
    docs: 'https://docs.expo.dev/versions/latest/sdk/keep-awake/',
    settings: [],
    methods: {
      on: { label: 'Keep screen on', help: 'Until "Let screen sleep" or the app closes.', inputs: [], outputs: OK },
      off: { label: 'Let screen sleep', help: '', inputs: [], outputs: OK },
      brightnessMax: { label: 'Full brightness', help: 'For this app only, e.g. while a QR code is shown at a counter.', inputs: [], outputs: OK },
      brightnessRestore: { label: 'Normal brightness', help: '', inputs: [], outputs: OK },
    },
  },
  calendar: {
    label: 'Calendar',
    icon: 'bi-calendar-plus',
    group: 'Productivity',
    description: 'Add a site visit, delivery or follow-up to the phone\'s calendar. The user confirms it; no calendar permission is needed.',
    packages: { 'expo-calendar': '~58.0.8' },
    docs: 'https://docs.expo.dev/versions/latest/sdk/calendar/',
    settings: [],
    methods: {
      addEvent: {
        label: 'Add to calendar',
        help: 'Opens the phone\'s calendar with the event filled in.',
        inputs: [
          { key: 'title', label: 'Title', type: 'value', required: true },
          { key: 'start', label: 'Starts', type: 'value', required: true, help: 'A date and time, e.g. a Date picker value or 2026-12-10 10:30' },
          { key: 'durationMinutes', label: 'Length (minutes)', type: 'number', default: 60, min: 5, max: 1440 },
          { key: 'location', label: 'Place (optional)', type: 'value' },
          { key: 'notes', label: 'Notes (optional)', type: 'value' },
        ],
        outputs: OK,
      },
    },
  },
  speech: {
    label: 'Speak Text',
    icon: 'bi-megaphone',
    group: 'Productivity',
    description: 'Read a message aloud, e.g. "Coupon accepted, 50 points added", in English or an Indian language.',
    packages: { 'expo-speech': '~58.0.4' },
    docs: 'https://docs.expo.dev/versions/latest/sdk/speech/',
    settings: [],
    methods: {
      speak: {
        label: 'Speak',
        help: 'The phone must have the language\'s voice installed (most Android phones have English and Hindi).',
        inputs: [
          { key: 'text', label: 'Text', type: 'value', required: true },
          { key: 'language', label: 'Language', type: 'select', default: 'en-IN', options: LANGUAGES },
          {
            key: 'rate',
            label: 'Speed',
            type: 'select',
            default: 'normal',
            options: [
              { value: 'slow', label: 'Slow' },
              { value: 'normal', label: 'Normal' },
              { value: 'fast', label: 'Fast' },
            ],
          },
          { key: 'wait', label: 'Wait until it finishes', type: 'boolean', default: false },
        ],
        outputs: OK,
      },
      stop: { label: 'Stop speaking', help: '', inputs: [], outputs: OK },
    },
  },
};

export const PLUGIN_KEYS = Object.keys(PLUGINS);

/** "Image Picker › Take photo" */
export const methodLabel = (plugin, method) => {
  const p = PLUGINS[plugin];
  const m = p && p.methods[method];
  return p && m ? `${p.label} › ${m.label}` : `${plugin || '?'}.${method || '?'}`;
};

/** Inputs of a method with defaults filled in (unknown keys dropped). */
export function methodInputs(plugin, method, given) {
  const m = PLUGINS[plugin] && PLUGINS[plugin].methods[method];
  if (!m) return {};
  const out = {};
  m.inputs
    .filter((i) => i.type !== 'value')
    .forEach((i) => {
      out[i.key] = given && given[i.key] !== undefined ? given[i.key] : i.default;
    });
  return out;
}

/** Method inputs that are screen values (kept in the step's "values"). */
export const valueInputs = (plugin, method) => {
  const m = PLUGINS[plugin] && PLUGINS[plugin].methods[method];
  return m ? m.inputs.filter((i) => i.type === 'value') : [];
};

/** Problems with a step's plugin, method and inputs (messages for the validator). */
export function checkPluginCall(args) {
  const a = args || {};
  const p = PLUGINS[a.plugin];
  if (!p) return [{ key: 'plugin', message: 'Choose a plugin (Data > Plugins lists them).' }];
  const m = p.methods[a.method];
  if (!m) return [{ key: 'method', message: `${p.label}: choose what to do (${Object.values(p.methods).map((x) => x.label).join(', ')}).` }];
  const out = [];
  const given = a.inputs || {};
  if (typeof given !== 'object' || Array.isArray(given)) return [{ key: 'inputs', message: 'inputs must be an object.' }];
  Object.keys(given).forEach((k) => {
    if (!m.inputs.some((i) => i.key === k && i.type !== 'value')) out.push({ key: `inputs/${k}`, message: `${m.label}: unknown setting "${k}".` });
  });
  const values = a.values || {};
  if (typeof values !== 'object' || Array.isArray(values)) return [...out, { key: 'values', message: 'values must be an object.' }];
  Object.keys(values).forEach((k) => {
    if (!m.inputs.some((i) => i.key === k && i.type === 'value')) out.push({ key: `values/${k}`, message: `${m.label}: unknown value "${k}".` });
  });
  m.inputs
    .filter((i) => i.type === 'value' && i.required)
    .forEach((i) => {
      const v = values[i.key];
      if (v === undefined || v === null || v === '') out.push({ key: `values/${i.key}`, message: `${m.label}: "${i.label}" is required.` });
    });
  m.inputs.forEach((i) => {
    if (i.type === 'value') return;
    const v = given[i.key];
    if (v === undefined) return;
    if (i.type === 'boolean' && typeof v !== 'boolean') out.push({ key: `inputs/${i.key}`, message: `${i.label}: true or false.` });
    if (i.type === 'number' && !(typeof v === 'number' && Number.isInteger(v) && v >= i.min && v <= i.max)) out.push({ key: `inputs/${i.key}`, message: `${i.label}: a whole number from ${i.min} to ${i.max}.` });
    if (i.type === 'select' && !i.options.some((o) => o.value === v)) out.push({ key: `inputs/${i.key}`, message: `${i.label}: one of ${i.options.map((o) => o.value).join(', ')}.` });
  });
  return out;
}

/** Plugin calls ("Call plugin" steps) in a design: [{ plugin, method, pointer }]. */
export function pluginUses(design) {
  const out = [];
  ((design && design.workflows) || []).forEach((w, wi) =>
    ((w && w.nodes) || []).forEach((n, ni) => {
      if (n && n.action === 'CallPlugin' && n.args) out.push({ plugin: n.args.plugin, method: n.args.method, pointer: `/workflows/${wi}/nodes/${ni}` });
    }),
  );
  return out;
}

/** Permission message of a plugin setting: the project's text, else the default. */
export const pluginSetting = (plugin, settings, key) => {
  const def = PLUGINS[plugin] && PLUGINS[plugin].settings.find((s) => s.key === key);
  const v = settings && typeof settings[key] === 'string' && settings[key].trim() ? settings[key].trim() : null;
  return v || (def ? def.default : null);
};
