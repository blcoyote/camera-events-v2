---
tags: [decision, deployment, docker, security]
created: 2026-12-17
---

# The runtime image is chiseled Ubuntu, not Alpine

> The production stage is `FROM scratch` plus a chiseled Ubuntu 24.04 rootfs
> (`base-files`, `libc6_libs`, `ca-certificates_data`, `tzdata_zoneinfo`) and
> the glibc Bun binary from `oven/bun:1-debian`. No shell, no package manager.

## Context

The runtime stage used `oven/bun:1-alpine` with `apk add openssl` and a
`/bin/sh` entrypoint that generated `SESSION_SECRET` into the data volume on
first start. Bun only links glibc (`libc`, `libpthread`, `libdl`, `libm`), and
production SQLite is the built-in `bun:sqlite`, so the app needs nothing else
at runtime.

## Decision

- A `chisel` stage (on `$BUILDPLATFORM`, `--arch $TARGETARCH`) builds the rootfs
  with `chisel` v1.5.1, installed via `go install`. It also creates `/app/data`
  owned by `1234:1234`, because the runtime cannot `mkdir`/`chown`.
- `entrypoint.sh` is gone. `getSessionConfig()` falls back to
  `SESSION_SECRET_FILE` (the image sets `/app/data/session_secret`), creating it
  with mode 600 when it is missing. It is the same path the old entrypoint used,
  so existing volumes keep their secret and sessions survive the upgrade.
  `SESSION_SECRET` still wins.
- The compose healthchecks use `bun -e "fetch(.../api/health/ready)"` instead of
  `wget`. Readiness checks the DB (open + `SELECT 1`, no write) **and** the
  session secret. So a missing secret that can't be created (e.g. an unwritable
  data volume on first start) marks the container unhealthy instead of failing
  only at login. Readiness does **not** prove the volume is writable: there's no
  write probe, to spare the Pi's SD card a write every 30 s. A file secret is cached only once it is valid (≥32 chars), so fixing the file
  needs no restart.
- Build stages stay on Alpine: they only produce JS.
- **Pinned build inputs** (security review of the first version):
  - All three `oven/bun` stages and `golang` are pinned by tag and digest. Dependabot
    bumps the `oven/bun` ones as one group, so build and runtime Bun never differ.
  - `chisel-releases` (slice definitions **and** the Ubuntu archive signing keys)
    is fetched at the commit in `CHISEL_RELEASES_COMMIT`, not the branch HEAD.
    Bump it by hand after reviewing the upstream diff.
  - `base-files_chisel` writes `/var/lib/chisel/manifest.wall`, the image's list of
    Ubuntu packages and versions. **Scanners don't read it:** Trivy 0.77 and Grype
    0.124 find zero Ubuntu packages in the image (they only read
    `/var/lib/dpkg/status`), so a clean scan proves nothing about glibc or openssl.
- **Hardening:** app code (`.output/`) is root-owned and read-only to uid 1234.
  The compose app services run `read_only` with a `/tmp` tmpfs, `cap_drop: ALL`
  and `no-new-privileges`. Only `/app/data` and `/tmp` are writable.
- **Patch freshness:** the chisel layer is cached and its inputs are pinned, so
  Ubuntu fixes only arrive on a no-cache build. `base-packages-check.yml` runs
  every Monday: it rebuilds just the chisel rootfs without cache and compares
  its package versions with the `:release` image's manifest. Only if they differ
  does it dispatch `build-image.yml` with `no_cache=true`, which then publishes
  and deploys like any main build. Most weeks nothing is built or deployed.
  The check lives in its own workflow on purpose: a skipped build inside
  `build-image.yml` would still count as a successful run and trigger
  `promote-release.yml` for an image that doesn't exist.
- **Promotion source:** `promote-release.yml` tags `release` from the run's unique
  `1.0.N` tag, not `sha-<commit>` (a no-cache rebuild of the same commit re-pushes
  that tag), and fails if that image's revision label doesn't match the SHA.

## Alternatives

- **Distroless (`gcr.io/distroless/cc`)**: works the same way, but it's Debian,
  and the goal was Ubuntu.
- **Keep the entrypoint and add `bash_bins`/`openssl_bins` slices**: that
  brings back the shell the change removes.

## Why it matters

- You can't `docker exec … sh` into the container. Debug with `bun -e`, or
  `docker cp` files out.
- A new runtime dependency (a native module, a CLI the app shells out to) needs
  its slice added to the `chisel cut` list. Otherwise it fails only at runtime.
- `chisel` fetches slice definitions from github.com and packages from
  archive.ubuntu.com / ports.ubuntu.com at build time.
- With `read_only: true`, a feature that writes anywhere but `/app/data` or `/tmp`
  fails in production only. With readiness as the healthcheck, Traefik stops
  routing to the container while the DB or the secret is broken.
