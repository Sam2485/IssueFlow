/**
 * Extracts a safe, user-facing error message and code from an Axios/API error.
 */
export function extractApiError(
  error,
  fallbackMessage = 'Something went wrong. Please try again.',
) {
  const responseData = error?.response?.data;
  const apiError = responseData?.error;

  return {
    status: error?.response?.status ?? null,
    code: apiError?.code ?? 'NETWORK_ERROR',
    message:
      apiError?.message ??
      (error?.message === 'Network Error'
        ? 'Unable to reach the server. Please check your connection.'
        : fallbackMessage),
    details: Array.isArray(apiError?.details) ? apiError.details : [],
  };
}
