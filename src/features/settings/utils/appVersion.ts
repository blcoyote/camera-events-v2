/** Build-time label for the app version; evaluated in vite.config.ts from CI's BUILD_VERSION/BUILD_REVISION. */
export function formatAppVersion(
  version: string | undefined,
  revision: string | undefined,
): string {
  if (!version) return 'dev'
  return revision ? `v${version} · ${revision.slice(0, 7)}` : `v${version}`
}
