# Bun's glibc build: the runtime is chiseled Ubuntu (glibc), not musl.
FROM oven/bun:1-debian AS bun

# Chiseled Ubuntu rootfs: only the slices Bun needs, no shell or package manager.
FROM --platform=$BUILDPLATFORM golang:1-bookworm AS chisel
ARG TARGETARCH
RUN go install github.com/canonical/chisel/cmd/chisel@v1.5.1
RUN mkdir /rootfs && chisel cut --release ubuntu-24.04 --arch "$TARGETARCH" --root /rootfs \
    base-files_base base-files_release-info libc6_libs ca-certificates_data tzdata_zoneinfo \
    && mkdir -p /rootfs/app/data && chown 1234:1234 /rootfs/app/data

FROM --platform=$BUILDPLATFORM oven/bun:1-alpine AS deps
WORKDIR /app
RUN apk add --no-cache python3 make g++
COPY package.json bun.lock* ./
COPY project.inlang/settings.json ./project.inlang/settings.json
COPY messages ./messages
RUN bun install --frozen-lockfile

FROM --platform=$BUILDPLATFORM oven/bun:1-alpine AS build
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
COPY --chown=1234:1234 --from=build /app/.output ./.output
COPY --chown=1234:1234 --from=build /app/src/features/shared/server/frigate/assets ./.output/server/assets/assets
USER 1234:1234
ENV NODE_ENV=production
ENV PORT=3000
# Generated on first start and kept in the data volume; SESSION_SECRET overrides it.
ENV SESSION_SECRET_FILE=/app/data/session_secret
EXPOSE 3000
CMD ["/usr/local/bin/bun", "run", ".output/server"]
