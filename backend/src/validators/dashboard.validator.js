import { z } from 'zod';

const boundedLimit = (defaultValue) =>
  z.coerce
    .number({ error: 'Limit must be a number' })
    .int('Limit must be an integer')
    .min(1, 'Limit must be at least 1')
    .max(20, 'Limit must not exceed 20')
    .default(defaultValue);

export const dashboardQuerySchema = z
  .object({
    activityLimit: boundedLimit(8),
    projectLimit: boundedLimit(6),
    overdueLimit: boundedLimit(5),
  })
  .strict();
