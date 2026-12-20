import { z } from 'zod';
import { ROLES, ROLE_VALUES } from '../constants/roles.js';
import { paginationQueryFields } from './common.validator.js';

export const USER_SORT_FIELDS = Object.freeze([
  'createdAt',
  'name',
  'email',
  'role',
  'lastLoginAt',
]);

export const listUsersQuerySchema = z
  .object({
    ...paginationQueryFields,
    role: z.enum(ROLE_VALUES).optional(),
    isActive: z.enum(['true', 'false']).optional(),
    sortBy: z.enum(USER_SORT_FIELDS).default('createdAt'),
  })
  .strict();

export const createUserSchema = z.object({
  name: z
    .string({ error: 'Name is required' })
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(80, 'Name must not exceed 80 characters'),
  email: z
    .string({ error: 'Email is required' })
    .trim()
    .toLowerCase()
    .min(1, 'Email is required')
    .max(254, 'Email must not exceed 254 characters')
    .pipe(z.email({ error: 'Please provide a valid email address' })),
  password: z
    .string({ error: 'Password is required' })
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must not exceed 128 characters'),
  role: z.enum(ROLE_VALUES).default(ROLES.DEVELOPER),
  jobTitle: z.string().trim().max(80, 'Job title must not exceed 80 characters').default(''),
});

export const updateUserSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters')
      .max(80, 'Name must not exceed 80 characters')
      .optional(),
    jobTitle: z.string().trim().max(80, 'Job title must not exceed 80 characters').optional(),
    role: z.enum(ROLE_VALUES).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });
