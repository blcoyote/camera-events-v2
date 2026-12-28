# Pinned by tag + digest; bump all three oven/bun lines together (one Dependabot group)
# so the build stages and the runtime binary run the same Bun version.
# Bun's glibc build: the runtime is chiseled Ubuntu (glibc), not musl.
FROM oven/bun:1.5.0-debian@sha256:5093ee12bc622d7a9bff71ead39a6f248e68d4161646ed6a208daa9464464709 AS bun

# Chiseled Ubuntu rootfs: only the slices Bun needs, no shell or package manager.
FROM --platform=$BUILDPLATFORM golang:1.27.5-bookworm@sha256:d4287285014a0f2664e06158c254c19ac707abbdc2120e66cf6a5b6b6d29ed8f AS chisel
ARG TARGETARCH
# chisel-releases holds the slice definitions and the Ubuntu archive signing keys:
# pin a reviewed commit of its ubuntu-24.04 branch instead of trusting its HEAD.
ARG CHISEL_RELEASES_COMMIT=c4cf1e9df3801c8df1e5714f386a599e0e50cb20
RUN go install github.com/canonical/chisel/cmd/chisel@v1.5.1
RUN git init -q /chisel-releases \
    && git -C /chisel-releases fetch -q --depth 1 https://github.com/canonical/chisel-releases.git "$CHISEL_RELEASES_COMMIT" \
    && git -C /chisel-releases checkout -q FETCH_HEAD
# base-files_chisel writes /var/lib/chisel/manifest.wall, the package list that
# base-packages-check.yml compares (Trivy and Grype don't read it).
RUN mkdir /rootfs && chisel cut --release /chisel-releases --arch "$TARGETARCH" --root /rootfs \
    base-files_base base-files_release-info base-files_chisel libc6_libs ca-certificates_data tzdata_zoneinfo \
    && mkdir -p /rootfs/app/data && chown 1234:1234 /rootfs/app/data

FROM --platform=$BUILDPLATFORM oven/bun:1.5.0-alpine@sha256:7e147893b5d516a55e86dddb9e2613c9ff255533f43d88ae870f5fc86e897645 AS deps
WORKDIR /app
RUN apk add --no-cache python3 make g++
COPY package.json bun.lock* ./
COPY project.inlang/settings.json ./project.inlang/settings.json
COPY messages ./messages
RUN bun install --frozen-lockfile

FROM --platform=$BUILDPLATFORM oven/bun:1.5.0-alpine@sha256:7e147893b5d516a55e86dddb9e2613c9ff255533f43d88ae870f5fc86e897645 AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Baked into the client bundle (vite.config.ts define); unset locally → "dev"
ARG BUILD_VERSION
ARG BUILD_REVISION
RUN bun run build

FROM scratch AS runtime
ARG BUILD_VERSION=dev
ARG BUILD_REVISION=unknown
ARG BUILD_DATE=unknown
LABEL org.opencontainers.image.title="camera-events-v2" \
    org.opencontainers.image.version="${BUILD_VERSION}" \
    org.opencontainers.image.revision="${BUILD_REVISION}" \
    org.opencontainers.image.created="${BUILD_DATE}"

COPY --from=chisel /rootfs /
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
# Code stays root-owned (read-only to the app user); only /app/data is writable.
COPY --from=build /app/.output ./.output
COPY --from=build /app/src/features/shared/server/frigate/assets ./.output/server/assets/assets
USER 1234:1234
ENV NODE_ENV=production
ENV PORT=3000
# Generated on first start and kept in the data volume; SESSION_SECRET overrides it.
ENV SESSION_SECRET_FILE=/app/data/session_secret
EXPOSE 3000
CMD ["/usr/local/bin/bun", "run", ".output/server"]
