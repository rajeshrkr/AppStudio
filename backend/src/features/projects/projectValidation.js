'use strict';

const { ANDROID_PACKAGE_PATTERN, EXPO_SLUG_PATTERN } = require('rnlcs-generator');
const { z, idParam, pagingQuery, optionalText, rowVersion, STATUS_VALUES } = require('../../shared/validation/commonSchemas');

const projectName = z
  .string({ required_error: 'Project name is required.' })
  .trim()
  .min(1, 'Project name is required.')
  .max(150, 'Project name must be 150 characters or fewer.');

const status = z.enum(STATUS_VALUES, { errorMap: () => ({ message: 'Status must be Draft, Active or Inactive.' }) });

/** http(s)://host[:port][/path] - no credentials, query or fragment (secrets never in app config). */
const BASE_URL = /^https?:\/\/[^\s/?#@]+(:\d+)?(\/[^\s?#]*)?$/;
const BASE_URL_MESSAGE = 'Use http(s)://host[:port][/path] without credentials.';

const projectSchemas = {
  projectIdParams: idParam('projectId'),
  versionParams: idParam('projectId').extend({ projectVersionId: z.coerce.number().int().positive() }),
  listQuery: pagingQuery.extend({ status: status.optional() }),
  createBody: z.object({
    projectName,
    description: optionalText(1000),
    status: status.default('Draft'),
    // Increment 76: Location & Tracking chosen at create (stored with the device settings).
    locationPolicy: z.unknown().optional(),
  }),
  updateBody: z.object({
    projectName,
    description: optionalText(1000),
    status,
    rowVersion,
  }),
  settingsBody: z.object({
    appDisplayName: optionalText(100),
    expoSlug: optionalText(100).refine((v) => v === null || EXPO_SLUG_PATTERN.test(v), 'Use lowercase letters, digits and hyphens, e.g. "field-service".'),
    androidPackage: optionalText(150).refine((v) => v === null || ANDROID_PACKAGE_PATTERN.test(v), 'Use reverse-domain format, e.g. com.company.app.'),
    apiBaseUrlDev: optionalText(400).refine((v) => v === null || BASE_URL.test(v), BASE_URL_MESSAGE),
    apiBaseUrlTest: optionalText(400).refine((v) => v === null || BASE_URL.test(v), BASE_URL_MESSAGE),
    apiBaseUrlProd: optionalText(400).refine((v) => v === null || (BASE_URL.test(v) && v.startsWith("https://")), "Production URL must use HTTPS without credentials."),
    themePrimaryColor: optionalText(7).refine((v) => v === null || /^#[0-9a-fA-F]{6}$/.test(v), 'Use a #RRGGBB colour.'),
  }),
  apiEndpointBody: z.object({
    apiBaseUrlDev: optionalText(400).refine(v => v === null || BASE_URL.test(v), BASE_URL_MESSAGE),
    apiBaseUrlTest: optionalText(400).refine(v => v === null || BASE_URL.test(v), BASE_URL_MESSAGE),
    apiBaseUrlProd: optionalText(400).refine(v => v === null || (BASE_URL.test(v) && v.startsWith('https://')), 'Production API must use HTTPS.'),
  }).strict(),
  createVersionBody: z.object({
    bumpType: z.enum(['Major', 'Minor', 'Patch'], { errorMap: () => ({ message: 'Version type must be Major, Minor or Patch.' }) }),
    releaseNotes: optionalText(1000),
  }),
};

module.exports = { projectSchemas };
