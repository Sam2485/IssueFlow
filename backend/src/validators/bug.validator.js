import { z } from 'zod';
import { BUG_SEVERITIES, BUG_SEVERITY_VALUES, BUG_STATUS_VALUES } from '../constants/bug.js';
import { objectIdSchema, paginationQueryFields } from './common.validator.js';

export const BUG_SORT_FIELDS = Object.freeze([
  'createdAt',
  'updatedAt',
  'severity',
  'status',
  'title',
  'resolvedAt',
]);

const nullableObjectIdSchema = z
  .union([z.null(), z.literal(''), objectIdSchema])
  .transform((val) => (val === '' ? null : val));

export const listBugsQuerySchema = z
  .object({
    ...paginationQueryFields,
    project: objectIdSchema.optional(),
    status: z.enum(BUG_STATUS_VALUES).optional(),
    severity: z.enum(BUG_SEVERITY_VALUES).optional(),
    assignee: objectIdSchema.optional(),
    reportedBy: objectIdSchema.optional(),
    sortBy: z.enum(BUG_SORT_FIELDS).default('createdAt'),
  })
  .strict();

export const createBugSchema = z
  .object({
    project: objectIdSchema,
    title: z
      .string({ error: 'Bug title is required' })
      .trim()
      .min(2, 'Bug title must be at least 2 characters')
      .max(160, 'Bug title must not exceed 160 characters'),
    description: z
      .string({ error: 'Bug description is required' })
      .trim()
      .min(2, 'Bug description must be at least 2 characters')
      .max(3000, 'Bug description must not exceed 3000 characters'),
    reproductionSteps: z
      .string({ error: 'Reproduction steps are required' })
      .trim()
      .min(2, 'Reproduction steps must be at least 2 characters')
      .max(4000, 'Reproduction steps must not exceed 4000 characters'),
    expectedResult: z
      .string({ error: 'Expected result is required' })
      .trim()
      .min(1, 'Expected result is required')
      .max(1500, 'Expected result must not exceed 1500 characters'),
    actualResult: z
      .string({ error: 'Actual result is required' })
      .trim()
      .min(1, 'Actual result is required')
      .max(1500, 'Actual result must not exceed 1500 characters'),
    severity: z.enum(BUG_SEVERITY_VALUES).default(BUG_SEVERITIES.MEDIUM),
    assignee: nullableObjectIdSchema.optional(),
  })
  .strict();

export const updateBugSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, 'Bug title must be at least 2 characters')
      .max(160, 'Bug title must not exceed 160 characters')
      .optional(),
    description: z
      .string()
      .trim()
      .min(2, 'Bug description must be at least 2 characters')
      .max(3000, 'Bug description must not exceed 3000 characters')
      .optional(),
    reproductionSteps: z
      .string()
      .trim()
      .min(2, 'Reproduction steps must be at least 2 characters')
      .max(4000, 'Reproduction steps must not exceed 4000 characters')
      .optional(),
    expectedResult: z
      .string()
      .trim()
      .min(1, 'Expected result is required')
      .max(1500, 'Expected result must not exceed 1500 characters')
      .optional(),
    actualResult: z
      .string()
      .trim()
      .min(1, 'Actual result is required')
      .max(1500, 'Actual result must not exceed 1500 characters')
      .optional(),
    severity: z.enum(BUG_SEVERITY_VALUES).optional(),
    assignee: nullableObjectIdSchema.optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const updateBugStatusSchema = z
  .object({
    status: z.enum(BUG_STATUS_VALUES),
  })
  .strict();
