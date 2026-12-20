export function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildPaginationMeta({ page, limit, total }) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    page,
    limit,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
  };
}

export function buildSortOption(sortBy, sortOrder, allowedFields, fallbackField = 'createdAt') {
  const field = allowedFields.includes(sortBy) ? sortBy : fallbackField;
  const direction = sortOrder === 'asc' ? 1 : -1;
  return { [field]: direction };
}
