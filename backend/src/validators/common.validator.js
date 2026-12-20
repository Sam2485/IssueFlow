import { z } from 'zod';

const OBJECT_ID_PATTERN = /^[a-fA-F0-9]{24}$/;

export const objectIdSchema = z
  .string({ error: 'ID is required' })
  .regex(OBJECT_ID_PATTERN, 'Invalid resource ID format');

export const objectIdParamSchema = z.object({
  id: objectIdSchema,
});

export const paginationQueryFields = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(100).optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
};
