/**
 * Sidebar navigation, grouped by task. `label` is short (it must fit the sidebar); `title` is the full
 * name shown as the tooltip. `phase` marks modules planned in later phases of the approved plan.
 */
export const NAV_GROUPS = [
  { key: 'home', label: null },
  { key: 'build', label: 'Build' },
  { key: 'data', label: 'Data' },
  { key: 'library', label: 'Components' },
  { key: 'delivery', label: 'Delivery' },
  { key: 'manage', label: 'Manage' },
  { key: 'help', label: 'Help & Training' },
];

export const NAV_ITEMS = [
  { group: 'home', to: '/', label: 'Dashboard', icon: 'bi-house-door-fill', end: true },
  { group: 'build', to: '/projects', label: 'Projects', icon: 'bi-folder-fill' },
  { group: 'build', to: '/projects', label: 'Status Updates', icon: 'bi-list-check', roles: ['Project Manager','Developer'], title: 'Open a project to update screen/application status' },
  { group: 'build', to: '/screens', label: 'Screens', icon: 'bi-phone', roles: ['Project Manager', 'Developer'] },
  { group: 'build', to: '/actions', label: 'Actions', icon: 'bi-diagram-3', roles: ['Project Manager', 'Developer'] }, // not for the Admin
  { group: 'build', to: '/preview', label: 'Preview', icon: 'bi-play-circle', roles: ['Project Manager', 'Developer'] },
  { group: 'build', to: '/ai-designer', label: 'AI App Designer', icon: 'bi-stars', roles: ['Project Manager', 'Developer'] },
  { group: 'data', to: '/data-sources', label: 'Stored Procedures', title: 'Allowed Stored Procedures', icon: 'bi-shield-check', roles: ['Project Manager'] },
  { group: 'data', to: '/api-endpoints', label: 'REST API Endpoints', icon: 'bi-globe', roles: ['Project Manager'] },
  { group: 'data', to: '/assets', label: 'Assets', title: 'Project assets: icons, logos and pictures (WebP, fixed sizes)', icon: 'bi-images', roles: ['Project Manager', 'Developer'] },
  { group: 'data', to: '/plugins', label: 'Plugins', title: 'Device features (camera, gallery, ...) that actions can call', icon: 'bi-plug', roles: ['Project Manager', 'Developer'] },
  { group: 'data', to: '/tools/api-tester', label: 'API Tester', title: 'Check any API like Postman (calls from the Studio server, audited, nothing saved)', icon: 'bi-send', roles: ['Admin', 'Project Manager'] },
  { group: 'data', to: '/development-tools/visual-sp-builder', label: 'Visual SP Builder', icon: 'bi-diagram-2', roles: ['Admin', 'Project Manager', 'Developer'] },
  { group: 'data', to: '/technical-docs', label: 'Technical Docs', icon: 'bi-file-earmark-code', roles: ['Admin', 'Project Manager'] },
  { group: 'library', to: '/components', label: 'Library', title: 'Component Library', icon: 'bi-boxes' },
  { group: 'library', to: '/component-requests', label: 'Requests', title: 'Component Requests', icon: 'bi-clipboard-check', roles: ['Admin', 'Project Manager'] },
  { group: 'delivery', to: '/builds', label: 'Build Requests', icon: 'bi-box-seam', roles: ['Admin', 'Project Manager'] },
  { group: 'delivery', to: '/external-apps', label: 'External Apps', title: 'Expo apps developed outside the Studio: upload a version, build its APK', icon: 'bi-box-arrow-in-down', roles: ['Admin', 'Project Manager'] },
  { group: 'manage', to: '/users', label: 'Users', icon: 'bi-people', roles: ['Admin'] },
  { group: 'manage', to: '/assignments', label: 'Assign Project', title: 'Assign a project to a Project Manager', icon: 'bi-person-check', roles: ['Admin'] },
  { group: 'manage', to: '/assignments', label: 'Assignments', title: 'Developer Assignments', icon: 'bi-person-check', roles: ['Project Manager'] },
  { group: 'manage', to: '/admin/project-transfer', label: 'Import / Export', title: 'Project Import / Export', icon: 'bi-arrow-left-right', roles: ['Admin'] },
  { group: 'manage', to: '/admin/expo-settings', label: 'Expo Build Settings', icon: 'bi-cloud-arrow-up', roles: ['Admin'] },
  { group: 'manage', to: '/admin/ai-settings', label: 'AI Configuration', icon: 'bi-robot', roles: ['Admin'] },
  { group: 'manage', to: '/app-monitor', label: 'App Monitor', icon: 'bi-activity' },
  { group: 'manage', to: '/app-sessions', label: 'App Sessions', title: 'Users signed in to installed apps, by device', icon: 'bi-phone-vibrate', roles: ['Admin', 'Project Manager'] },
  { group: 'manage', to: '/studio-monitor', label: 'Studio App Monitor', icon: 'bi-bug', roles: ['Admin'] },
  { group: 'manage', to: '/audit-logs', label: 'Audit Logs', icon: 'bi-journal-text', roles: ['Admin'] },
  { group: 'help', to: '/help-center', label: 'Role Handbook', title: 'HTML guide for your Studio role', icon: 'bi-book', roles: ['Admin', 'Project Manager', 'Developer'] },
  { group: 'manage', to: '/style-guide', label: 'Style Guide', icon: 'bi-palette', roles: ['Admin'] },
];

/** Groups with the items a role can see (empty groups are left out). */
export function navFor(role) {
  const visible = NAV_ITEMS.filter((item) => !item.roles || item.roles.includes(role));
  return NAV_GROUPS.map((g) => ({ ...g, items: visible.filter((i) => i.group === g.key) })).filter((g) => g.items.length);
}
