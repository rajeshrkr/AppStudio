/**
 * Screen templates: professional starting layouts (login, dashboard, list, detail, form, wizard, profile,
 * success / empty state) built from the project's published master components, on the design scales
 * (shared/designSystem: 4-point spacing, named font sizes). Each list already has its empty text, so the
 * empty state is designed too. Pure: returns a new design; the caller applies it as one undo step.
 */
import { createNode, insertNode, allNodes } from './treeOps';
import { freeComponentName } from '@app-template/shared/componentNameRules';

const ROOT = { parentId: null, slot: null };

// ------------------------------------------------------------- building blocks
const n = (type, name, props = {}, extra = {}) => ({ type, name, props, ...extra });
const heading = (name, text, variant = 'heading2', style) => n('Text', name, { text, variant }, style ? { style } : {});
const caption = (name, text, style) => n('Text', name, { text, variant: 'caption' }, { style: { marginBottom: 16, ...(style || {}) } });
const card = (name, children, style, props = {}) => n('Container', name, { direction: 'vertical', border: true, ...props }, { children, style: { marginBottom: 16, ...(style || {}) } });
const plain = (name, children, props = {}, style) => n('Container', name, { direction: 'vertical', border: false, ...props }, { children, ...(style ? { style } : {}) });
const button = (name, text, variant = 'primary', props = {}) => n('Button', name, { text, variant, fullWidth: true, ...props }, { style: { marginTop: 8 } });
const field = (name, label, props = {}) => n('TextBox', name, { label, placeholder: `Enter ${label.toLowerCase()}`, ...props });
const show = (name, label, value, props = {}) => n('DisplayField', name, { label, value, ...props });
const center = { alignItems: 'center', justifyContent: 'center' };

export const SCREEN_TEMPLATES = [
  {
    key: 'login',
    label: 'Login',
    icon: 'bi-box-arrow-in-right',
    description: 'Brand icon, welcome text, mobile number and PIN, Sign in.',
    title: 'Sign in',
    build: () => [
      plain('brandBox', [
        n('Icon', 'brandIcon', { name: 'shield-lock', size: 56 }, { style: { marginTop: 40, marginBottom: 16 } }),
        heading('welcomeTitle', 'Welcome back', 'heading1', { textAlign: 'center' }),
        caption('welcomeHint', 'Sign in with your registered mobile number', { textAlign: 'center', marginBottom: 24 }),
      ], center),
      card('loginCard', [
        field('mobileBox', 'Mobile number', { inputType: 'phone', icon: 'phone', required: true, maxLength: 10 }),
        field('pinBox', 'PIN', { inputType: 'password', icon: 'lock', required: true, maxLength: 6 }),
        button('signInButton', 'Sign in', 'primary', { icon: 'box-arrow-in-right' }),
      ], { paddingHorizontal: 16, paddingVertical: 16 }),
      n('Button', 'forgotButton', { text: 'Forgot PIN?', variant: 'secondary' }, { style: { alignSelf: 'center' } }),
    ],
  },
  {
    key: 'dashboard',
    label: 'Dashboard',
    icon: 'bi-speedometer2',
    description: 'Greeting, four KPI cards in two columns, recent activity list.',
    title: 'Home',
    build: () => [
      heading('greetingTitle', 'Good morning', 'heading2'),
      caption('greetingHint', "Here is today's summary"),
      n('Columns', 'kpiColumns', { count: 2, gap: 'md', phone: 'keep' }, {
        slots: {
          col1: [
            n('MetricCard', 'ordersMetric', { title: 'Orders today', value: '0', icon: 'bag-check' }, { style: { marginBottom: 12 } }),
            n('MetricCard', 'pendingMetric', { title: 'Pending', value: '0', icon: 'hourglass-split', positiveIsGood: false }),
          ],
          col2: [
            n('MetricCard', 'salesMetric', { title: 'Sales', value: '0', format: 'currency', icon: 'currency-rupee' }, { style: { marginBottom: 12 } }),
            n('MetricCard', 'visitsMetric', { title: 'Visits', value: '0', icon: 'geo-alt' }),
          ],
        },
        style: { marginBottom: 24 },
      }),
      heading('recentTitle', 'Recent activity', 'heading3', { marginBottom: 8 }),
      n('CardList', 'recentList', { layout: 'list', emptyText: 'No activity yet today.', showChevron: true }),
    ],
  },
  {
    key: 'list',
    label: 'List with search',
    icon: 'bi-list-ul',
    description: 'Title, search box, card list with an empty state.',
    title: 'Orders',
    build: () => [
      heading('listTitle', 'Orders', 'heading2', { marginBottom: 12 }),
      n('SearchBox', 'listSearch', { placeholder: 'Search by number or customer' }, { style: { marginBottom: 12 } }),
      n('CardList', 'itemsList', { layout: 'card', emptyText: 'No orders yet. New orders appear here.', showChevron: true }),
    ],
  },
  {
    key: 'detail',
    label: 'Detail',
    icon: 'bi-card-text',
    description: 'Header card with status, read-only fields, Edit and Back.',
    title: 'Order details',
    build: () => [
      card('headerCard', [
        heading('detailTitle', 'Order #1024', 'heading2'),
        n('StatusBadge', 'detailStatus', { value: 'Approved', tone: 'auto' }, { style: { alignSelf: 'flex-start', marginTop: 8 } }),
      ], { paddingHorizontal: 16, paddingVertical: 16 }),
      card('infoCard', [
        show('customerField', 'Customer', 'Customer name', { icon: 'person' }),
        show('dateField', 'Date', '', { format: 'date', icon: 'calendar3', emptyText: '-' }),
        show('amountField', 'Amount', '0', { format: 'currency', icon: 'currency-rupee' }),
        show('notesField', 'Notes', '', { emptyText: 'No notes', icon: 'chat-left-text' }),
      ], { paddingHorizontal: 16, paddingVertical: 8 }),
      button('editButton', 'Edit', 'primary', { icon: 'pencil' }),
      button('backButton', 'Back', 'secondary'),
    ],
  },
  {
    key: 'form',
    label: 'Form',
    icon: 'bi-ui-checks',
    description: 'Title, hint, grouped fields in a card, one Save button.',
    title: 'New request',
    build: () => [
      heading('formTitle', 'New request', 'heading2'),
      caption('formHint', 'Fields marked * are required'),
      card('formCard', [
        field('nameBox', 'Name', { required: true, maxLength: 100 }),
        n('Dropdown', 'categoryBox', { label: 'Category', placeholder: 'Select category', required: true }),
        n('DatePicker', 'dateBox', { label: 'Date', defaultValue: 'today', required: true }),
        field('notesBox', 'Notes', { inputType: 'multiline', maxLength: 500, helpText: 'Up to 500 characters' }),
      ], { paddingHorizontal: 16, paddingVertical: 16 }),
      button('saveButton', 'Save', 'primary', { icon: 'check2' }),
    ],
  },
  {
    key: 'wizard',
    label: 'Step wizard',
    icon: 'bi-signpost-split',
    description: 'Two-step wizard: details, then review and submit.',
    title: 'New application',
    build: () => [
      n('StepWizard', 'applyWizard', {
        steps: [{ id: 'step_details', title: 'Details' }, { id: 'step_review', title: 'Review' }],
        validateSteps: true,
        nextText: 'Next',
        backText: 'Back',
        finishText: 'Submit',
      }, {
        slots: {
          step_details: [
            field('applicantBox', 'Full name', { required: true, maxLength: 100 }),
            field('mobileNoBox', 'Mobile number', { inputType: 'phone', required: true, maxLength: 10 }),
            field('emailBox', 'Email', { inputType: 'email' }),
          ],
          step_review: [
            heading('reviewTitle', 'Check your details', 'heading3', { marginBottom: 8 }),
            caption('reviewHint', 'Press Submit to send your application.'),
          ],
        },
      }),
    ],
  },
  {
    key: 'profile',
    label: 'Profile',
    icon: 'bi-person-badge',
    description: 'Avatar, name and role, contact details, settings, Sign out.',
    title: 'Profile',
    build: () => [
      plain('profileHeader', [
        n('Icon', 'avatarIcon', { name: 'person-circle', size: 72 }, { style: { marginTop: 16, marginBottom: 8 } }),
        heading('profileName', 'User name', 'heading2', { textAlign: 'center' }),
        caption('profileRole', 'Role / Department', { textAlign: 'center' }),
      ], center),
      card('contactCard', [
        show('mobileField', 'Mobile', '', { icon: 'phone', emptyText: '-' }),
        show('emailField', 'Email', '', { icon: 'envelope', emptyText: '-' }),
        show('branchField', 'Branch', '', { icon: 'building', emptyText: '-' }),
      ], { paddingHorizontal: 16, paddingVertical: 8 }),
      card('settingsCard', [n('Switch', 'notifySwitch', { text: 'Notifications', defaultValue: true, icon: 'bell' })], { paddingHorizontal: 16, paddingVertical: 8 }),
      button('signOutButton', 'Sign out', 'danger', { icon: 'box-arrow-right' }),
    ],
  },
  {
    key: 'success',
    label: 'Success / empty state',
    icon: 'bi-check2-circle',
    description: 'Large icon, message, primary and secondary action.',
    title: 'Done',
    build: () => [
      plain('stateBox', [
        n('Icon', 'stateIcon', { name: 'check-circle-fill', size: 72 }, { style: { marginTop: 64, marginBottom: 16, color: undefined } }),
        heading('stateTitle', 'Request submitted', 'heading2', { textAlign: 'center' }),
        n('Text', 'stateMessage', { text: 'We will let you know when it is approved.', variant: 'body' }, { style: { textAlign: 'center', marginTop: 8, marginBottom: 32 } }),
      ], center),
      button('doneButton', 'Done', 'primary'),
      button('viewButton', 'View details', 'secondary'),
    ],
  },
];

export const templateByKey = (key) => SCREEN_TEMPLATES.find((t) => t.key === key) || null;

function collectTypes(specs, out = new Set()) {
  specs.forEach((s) => {
    out.add(s.type);
    if (s.children) collectTypes(s.children, out);
    if (s.slots) Object.values(s.slots).forEach((l) => collectTypes(l, out));
  });
  return out;
}

/** Component types a template uses (all must be published as master components). */
export const templateTypes = (key) => [...collectTypes(templateByKey(key)?.build() || [])];

const cleanStyle = (style) => {
  const s = Object.fromEntries(Object.entries(style || {}).filter(([, v]) => v !== undefined));
  return Object.keys(s).length ? s : undefined;
};

/**
 * Adds a template to the screen. options: { masters ({ type: ComponentID }), replace (remove the current components
 * first) }. Sets the screen title when it has none. Returns { design, rootIds }.
 */
export function applyScreenTemplate(design, key, options = {}) {
  const t = templateByKey(key);
  if (!t) throw new Error(`Unknown template ${key}.`);
  const { masters = {}, replace = false } = options;
  const specs = t.build();
  const missing = [...collectTypes(specs)].filter((type) => !masters[type]);
  if (missing.length) throw new Error(`Not published as master components: ${missing.join(', ')}. Ask the Admin to publish them.`);

  let d = replace ? { ...design, components: [] } : design;
  // Templates use Design JSON 1.2 components (Text, Icon, Metric Card...); designs are only ever moved up.
  if (Number(String(d.schemaVersion || '1.0').split('.')[1] || 0) < 2) d = { ...d, schemaVersion: '1.2' };
  if (!String(d.screen?.title || '').trim()) d = { ...d, screen: { ...(d.screen || {}), title: t.title } };

  const place = (spec, ref, index) => {
    const node = createNode(d, spec.type, spec.props);
    node.name = freeComponentName(spec.name, allNodes(d).map((x) => x.node.name));
    node.props = { ...node.props, ...spec.props };
    const style = cleanStyle(spec.style);
    if (style) node.style = style;
    node.masterComponentId = masters[spec.type];
    d = insertNode(d, ref, index, node);
    (spec.children || []).forEach((c, i) => place(c, { parentId: node.id, slot: null }, i));
    Object.entries(spec.slots || {}).forEach(([slot, list]) => list.forEach((c, i) => place(c, { parentId: node.id, slot }, i)));
    return node.id;
  };
  const start = (d.components || []).length;
  const rootIds = specs.map((s, i) => place(s, ROOT, start + i));
  return { design: d, rootIds };
}
