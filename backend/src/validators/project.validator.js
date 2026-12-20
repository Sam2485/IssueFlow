import { z } from 'zod';
import { PROJECT_STATUSES, PROJECT_STATUS_VALUES } from '../constants/project.js';
import { objectIdSchema, paginationQueryFields } from './common.validator.js';

export const PROJECT_SORT_FIELDS = Object.freeze([
  'createdAt',
  'updatedAt',
  'name',
  'startDate',
  'deadline',
  'status',
]);

const EDITABLE_PROJECT_STATUSES = Object.freeze(
  PROJECT_STATUS_VALUES.filter((status) => status !== PROJECT_STATUSES.ARCHIVED),
);

const dateField = (label) =>
  z.coerce.date({
    error: `Please provide a valid ${label}`,
  });

export const listProjectsQuerySchema = z
  .object({
    ...paginationQueryFields,
    status: z.enum(PROJECT_STATUS_VALUES).optional(),
    manager: objectIdSchema.optional(),
    sortBy: z.enum(PROJECT_SORT_FIELDS).default('createdAt'),
  })
  .strict();

export const createProjectSchema = z
  .object({
    name: z
      .string({ error: 'Project name is required' })
      .trim()
      .min(2, 'Project name must be at least 2 characters')
      .max(120, 'Project name must not exceed 120 characters'),
    description: z
      .string()
      .trim()
      .max(2000, 'Project description must not exceed 2000 characters')
      .default(''),
    manager: objectIdSchema.optional(),
    members: z.array(objectIdSchema).max(50, 'Cannot add more than 50 members at once').default([]),
    startDate: dateField('start date'),
    deadline: dateField('deadline'),
    status: z.enum(EDITABLE_PROJECT_STATUSES).default(PROJECT_STATUSES.ACTIVE),
  })
  .refine((data) => data.deadline.getTime() >= data.startDate.getTime(), {
    path: ['deadline'],
    message: 'Deadline must be on or after the start date',
  });

export const updateProjectSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Project name must be at least 2 characters')
      .max(120, 'Project name must not exceed 120 characters')
      .optional(),
    description: z
      .string()
      .trim()
      .max(2000, 'Project description must not exceed 2000 characters')
      .optional(),
    manager: objectIdSchema.optional(),
    startDate: dateField('start date').optional(),
    deadline: dateField('deadline').optional(),
    status: z.enum(EDITABLE_PROJECT_STATUSES).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const archiveProjectSchema = z.object({
  archived: z.boolean({ error: 'archived boolean flag is required' }),
});

export const addMembersSchema = z.object({
  userIds: z
    .array(objectIdSchema)
    .min(1, 'Select at least one user to add')
    .max(50, 'Cannot add more than 50 members at once'),
});

export const memberParamsSchema = z.object({
  id: objectIdSchema,
  userId: objectIdSchema,
});

export const projectActivityQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(15),
  })
  .strict();
