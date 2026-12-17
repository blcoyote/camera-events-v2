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
- The compose healthchecks use `bun -e "fetch(.../api/health)"` instead of `wget`.
- Build stages stay on Alpine: they only produce JS.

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
