import { z } from 'zod';
import { TASK_PRIORITY_VALUES, TASK_STATUS_VALUES } from '../constants/task.js';
import { objectIdSchema, paginationQueryFields } from './common.validator.js';

export const TASK_SORT_FIELDS = Object.freeze([
  'createdAt',
  'updatedAt',
  'deadline',
  'priority',
  'status',
  'title',
  'position',
]);

const nullableDateSchema = z
  .union([z.null(), z.literal(''), z.coerce.date({ error: 'Please provide a valid deadline' })])
  .transform((val) => (val === '' ? null : val));

const nullableObjectIdSchema = z
  .union([z.null(), z.literal(''), objectIdSchema])
  .transform((val) => (val === '' ? null : val));

export const listTasksQuerySchema = z
  .object({
    ...paginationQueryFields,
    project: objectIdSchema.optional(),
    status: z.enum(TASK_STATUS_VALUES).optional(),
    priority: z.enum(TASK_PRIORITY_VALUES).optional(),
    assignee: objectIdSchema.optional(),
    overdue: z.enum(['true', 'false']).optional(),
    sortBy: z.enum(TASK_SORT_FIELDS).default('createdAt'),
  })
  .strict();

export const createTaskSchema = z
  .object({
    project: objectIdSchema,
    title: z
      .string({ error: 'Task title is required' })
      .trim()
      .min(2, 'Task title must be at least 2 characters')
      .max(160, 'Task title must not exceed 160 characters'),
    description: z
      .string()
      .trim()
      .max(4000, 'Task description must not exceed 4000 characters')
      .default(''),
    priority: z.enum(TASK_PRIORITY_VALUES).default('Medium'),
    assignee: nullableObjectIdSchema.optional().default(null),
    deadline: nullableDateSchema.optional().default(null),
  })
  .strict();

export const updateTaskSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, 'Task title must be at least 2 characters')
      .max(160, 'Task title must not exceed 160 characters')
      .optional(),
    description: z
      .string()
      .trim()
      .max(4000, 'Task description must not exceed 4000 characters')
      .optional(),
    priority: z.enum(TASK_PRIORITY_VALUES).optional(),
    assignee: nullableObjectIdSchema.optional(),
    deadline: nullableDateSchema.optional(),
    position: z.number().finite().min(0, 'Position cannot be negative').optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const updateTaskStatusSchema = z
  .object({
    status: z.enum(TASK_STATUS_VALUES),
    position: z.number().finite().min(0, 'Position cannot be negative').optional(),
  })
  .strict();
