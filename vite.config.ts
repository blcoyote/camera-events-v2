import { defineConfig } from 'vitest/config'
import type { Plugin } from 'vite'
import { devtools } from '@tanstack/devtools-vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { swPlugin } from './vite-plugin-sw.ts'
import { nitro } from 'nitro/vite'
import { paraglideVitePlugin } from '@inlang/paraglide-js'
import { formatAppVersion } from './src/features/settings/utils/appVersion.ts'

const isTest = !!process.env.VITEST

/**
 * Nitro's dev middleware pre-check skips requests where `Sec-Fetch-Dest` is
 * non-document-like (e.g. "image"). API routes that proxy images (thumbnails,
 * snapshots, camera stills) would receive 404 in dev because the request never
 * reaches the Nitro handler. Stripping the header for /api/* requests before
 * Nitro's middleware sees it restores correct behaviour without affecting prod.
 */
function apiDevMiddlewarePlugin(): Plugin {
  return {
    name: 'api-dev-middleware',
    enforce: 'pre',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url?.startsWith('/api/')) {
          delete req.headers['sec-fetch-dest']
        }
        next()
      })
    },
  }
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(
      formatAppVersion(process.env.BUILD_VERSION, process.env.BUILD_REVISION),
    ),
  },
  preview: {
    allowedHosts: true,
  },
  resolve: {
    tsconfigPaths: true,
  },
  plugins: [
    apiDevMiddlewarePlugin(),
    tailwindcss(),
    paraglideVitePlugin({
      project: './project.inlang',
      outdir: './src/paraglide',
      emitTsDeclarations: false,
      // paraglide 3 defaults Vite to virtual-modules, which requires TS declarations
      outputStructure: 'message-modules',
      strategy: ['cookie', 'preferredLanguage', 'baseLocale'],
    }),
    ...(isTest ? [] : [devtools(), tanstackStart(), nitro({ preset: 'bun' })]),
    viteReact(),
    ...(isTest ? [] : [swPlugin()]),
  ],
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
          exclude: ['src/**/*.stories.*'],
          setupFiles: ['./src/test-setup.ts'],
        },
      },
    ],
  },
})
