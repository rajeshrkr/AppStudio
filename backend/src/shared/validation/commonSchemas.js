'use strict';

const { z } = require('zod');

const MAX_PAGE_SIZE = 200;
const STATUS_VALUES = ['Draft', 'Active', 'Inactive'];

const idParam = (name) =>
  z.object({
    [name]: z.coerce
      .number({ invalid_type_error: `${name} must be a number.` })
      .int()
      .positive(`${name} must be a positive number.`),
  });

const pagingQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(10),
  search: z.string().trim().max(100).optional(),
});

const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max, `Must be ${max} characters or fewer.`)
    .optional()
    .nullable()
    .transform((value) => (value ? value : null));

/** Base64 of the 8-byte SQL ROWVERSION used for optimistic concurrency. */
const rowVersion = z
  .string()
  .regex(/^[A-Za-z0-9+/]{11}=$/, 'rowVersion is not valid.')
  .optional()
  .nullable();

module.exports = { z, idParam, pagingQuery, optionalText, rowVersion, STATUS_VALUES, MAX_PAGE_SIZE };
