export function getSignInHref(returnTo?: string): string {
  return returnTo
    ? `/api/auth/google?returnTo=${encodeURIComponent(returnTo)}`
    : '/api/auth/google'
}
