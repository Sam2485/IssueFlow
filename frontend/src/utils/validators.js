const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateLoginForm({ email, password }) {
  const errors = {};
  const trimmedEmail = String(email ?? '').trim();
  const rawPassword = String(password ?? '');

  if (!trimmedEmail) {
    errors.email = 'Email address is required.';
  } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
    errors.email = 'Please enter a valid email address.';
  }

  if (!rawPassword) {
    errors.password = 'Password is required.';
  }

  return errors;
}

/**
 * Computes up to two uppercase initials for avatar circles.
 */
export function getUserInitials(name) {
  const parts = String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (parts.length === 0) {
    return 'U';
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function validateUserForm({ mode, name, email, password }) {
  const errors = {};
  const trimmedName = String(name ?? '').trim();
  const trimmedEmail = String(email ?? '').trim();
  const rawPassword = String(password ?? '');

  if (trimmedName.length < 2) {
    errors.name = 'Name must be at least 2 characters.';
  } else if (trimmedName.length > 80) {
    errors.name = 'Name must not exceed 80 characters.';
  }

  if (mode === 'create') {
    if (!trimmedEmail) {
      errors.email = 'Email address is required.';
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }

    if (rawPassword.length < 8) {
      errors.password = 'Password must be at least 8 characters.';
    } else if (rawPassword.length > 128) {
      errors.password = 'Password must not exceed 128 characters.';
    }
  }

  return errors;
}

export function validateProjectForm({ name, startDate, deadline }) {
  const errors = {};
  const trimmedName = String(name ?? '').trim();

  if (trimmedName.length < 2) {
    errors.name = 'Project name must be at least 2 characters.';
  } else if (trimmedName.length > 120) {
    errors.name = 'Project name must not exceed 120 characters.';
  }

  if (!startDate) {
    errors.startDate = 'Start date is required.';
  }

  if (!deadline) {
    errors.deadline = 'Deadline is required.';
  } else if (startDate && new Date(deadline).getTime() < new Date(startDate).getTime()) {
    errors.deadline = 'Deadline must be on or after the start date.';
  }

  return errors;
}

export function validateTaskForm({ project, title, mode = 'create' }) {
  const errors = {};
  const trimmedTitle = String(title ?? '').trim();

  if (mode === 'create' && !project) {
    errors.project = 'Please select a project.';
  }

  if (trimmedTitle.length < 2) {
    errors.title = 'Task title must be at least 2 characters.';
  } else if (trimmedTitle.length > 160) {
    errors.title = 'Task title must not exceed 160 characters.';
  }

  return errors;
}

export function validateBugForm({
  project,
  title,
  description,
  reproductionSteps,
  expectedResult,
  actualResult,
  mode = 'create',
}) {
  const errors = {};
  const trimmedTitle = String(title ?? '').trim();
  const trimmedDescription = String(description ?? '').trim();
  const trimmedSteps = String(reproductionSteps ?? '').trim();
  const trimmedExpected = String(expectedResult ?? '').trim();
  const trimmedActual = String(actualResult ?? '').trim();

  if (mode === 'create' && !project) {
    errors.project = 'Please select a project.';
  }

  if (trimmedTitle.length < 2) {
    errors.title = 'Bug title must be at least 2 characters.';
  } else if (trimmedTitle.length > 160) {
    errors.title = 'Bug title must not exceed 160 characters.';
  }

  if (trimmedDescription.length < 2) {
    errors.description = 'Description must be at least 2 characters.';
  } else if (trimmedDescription.length > 3000) {
    errors.description = 'Description must not exceed 3000 characters.';
  }

  if (trimmedSteps.length < 2) {
    errors.reproductionSteps = 'Reproduction steps must be at least 2 characters.';
  } else if (trimmedSteps.length > 4000) {
    errors.reproductionSteps = 'Reproduction steps must not exceed 4000 characters.';
  }

  if (!trimmedExpected) {
    errors.expectedResult = 'Expected result is required.';
  } else if (trimmedExpected.length > 1500) {
    errors.expectedResult = 'Expected result must not exceed 1500 characters.';
  }

  if (!trimmedActual) {
    errors.actualResult = 'Actual result is required.';
  } else if (trimmedActual.length > 1500) {
    errors.actualResult = 'Actual result must not exceed 1500 characters.';
  }

  return errors;
}

/**
 * Guards against open redirects by allowing only internal relative paths.
 */
export function getSafeRedirectPath(locationState, fallback = '/overview') {
  const from = locationState?.from;
  if (typeof from !== 'string') {
    return fallback;
  }
  if (!from.startsWith('/') || from.startsWith('//') || from.startsWith('/login')) {
    return fallback;
  }
  return from;
}
