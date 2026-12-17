'use strict';

const { z, idParam, pagingQuery, optionalText, rowVersion, STATUS_VALUES } = require('../../shared/validation/commonSchemas');

/** Only "Screen" is approved today; further types require a change request. */
const SCREEN_TYPES = ['Screen', 'AnimatedLanding'];

const screenName = z
  .string({ required_error: 'Screen name is required.' })
  .trim()
  .min(1, 'Screen name is required.')
  .max(150, 'Screen name must be 150 characters or fewer.');

const status = z.enum(STATUS_VALUES, { errorMap: () => ({ message: 'Status must be Draft, Active or Inactive.' }) });
const screenType = z.enum(SCREEN_TYPES, { errorMap: () => ({ message: 'Screen type is not supported.' }) });

const screenSchemas = {
  projectIdParams: idParam('projectId'),
  screenIdParams: idParam('screenId'),
  listQuery: pagingQuery.extend({
    status: status.optional(),
    projectId: z.coerce.number().int().positive().optional(),
  }),
  createBody: z.object({
    screenName,
    description: optionalText(1000),
    screenType: screenType.default('Screen'),
    status: status.default('Draft'),
    isAppStartScreen: z.boolean().default(false),
    landingConfig: z.object({ logoUri: z.string().max(500).default(''), slogan: z.string().max(200).default(''), backgroundColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#153B78'), logoAnimation: z.enum(['fade','zoom','pulse','bounce']).default('zoom'), sloganAnimation: z.enum(['fade','slide']).default('fade'), durationSeconds: z.number().int().min(1).max(10).default(3), nextScreenId: z.number().int().positive().nullable().default(null), navigationMode: z.enum(['fixed','auth']).default('fixed'), loginScreenId: z.number().int().positive().nullable().default(null), dashboardScreenId: z.number().int().positive().nullable().default(null) }).nullable().default(null),
  }),
  updateBody: z.object({
    screenName,
    description: optionalText(1000),
    screenType,
    status,
    isAppStartScreen: z.boolean().default(false),
    landingConfig: z.object({ logoUri: z.string().max(500).default(''), slogan: z.string().max(200).default(''), backgroundColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#153B78'), logoAnimation: z.enum(['fade','zoom','pulse','bounce']).default('zoom'), sloganAnimation: z.enum(['fade','slide']).default('fade'), durationSeconds: z.number().int().min(1).max(10).default(3), nextScreenId: z.number().int().positive().nullable().default(null), navigationMode: z.enum(['fixed','auth']).default('fixed'), loginScreenId: z.number().int().positive().nullable().default(null), dashboardScreenId: z.number().int().positive().nullable().default(null) }).nullable().default(null),
    rowVersion,
  }),
};

module.exports = { screenSchemas, SCREEN_TYPES };
