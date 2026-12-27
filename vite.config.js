import process from 'node:process'
import { existsSync, readFileSync } from 'node:fs'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

const previewProxy = port => {
  const file = process.env.NEX_PREVIEW_VOICE_KEY_FILE
  const web = process.env.NEX_PREVIEW_WEB_ORIGIN
  const api = process.env.NEX_PREVIEW_API_ORIGIN
  const enabled = file && /^http:\/\/(localhost|127\.0\.0\.1):[1-9]\d{0,4}$/.test(web)
    && api === `http://127.0.0.1:${port}`
  return server => {
    server.on('proxyReq', (outgoing, request) => {
      outgoing.removeHeader('x-nex-preview')
      if (!enabled || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress)) return
      const { host, origin } = request.headers
      if ('http://' + host !== web || request.headers['sec-fetch-site'] !== 'same-origin') return
      const read = request.method === 'GET' && request.url === '/api/v1/assistant/capabilities'
      const write = request.method === 'POST' && origin === web && /^\/api\/v1\/assistant\/preview-(call|chat)$/.test(request.url)
      if (!read && !write) return
      try {
        const key = readFileSync(file, 'utf8').trim()
        if (/^[0-9a-f]{64}$/.test(key)) outgoing.setHeader('X-Nex-Preview', key)
      } catch { /* Missing credentials disable preview only. */ }
    })
  }
}

export default defineConfig(({ command, mode }) => {
  const port = Number(loadEnv(mode, '.', 'NEX_API_PROXY_PORT').NEX_API_PROXY_PORT)
  const configure = previewProxy(port)
  const testing = Boolean(process.env.NODE_TEST_CONTEXT)
  const privateBuild = command === 'build' && loadEnv(mode, '.', 'VITE_HOSTED_PREVIEW').VITE_HOSTED_PREVIEW === 'true'
  const proxy = Number.isInteger(port) && port > 0 && port <= 65535
    ? {
      '/api': { target: `http://127.0.0.1:${port}`, changeOrigin: true, configure },
      '/socket.io': { target: `http://127.0.0.1:${port}`, changeOrigin: true, ws: true },
    }
    : undefined
  return {
    // The optional, untracked films directory is served by Vite dev only.
    define: {
      'import.meta.env.NEX_DEMO_ARTWORK': command === 'serve' && existsSync('films/SOURCES.md'),
      // The private preview only serves the allowlisted HTML/JS/CSS bundle.
      // Normal builds stream the stable URL from public/ with byte ranges.
      'import.meta.env.NEX_INLINE_PROJECTION': JSON.stringify(privateBuild
        ? 'data:video/mp4;base64,' + readFileSync(new URL('./public/trailers/nex-orbit.mp4', import.meta.url)).toString('base64')
        : ''),
    },
    // Editing test cases or notes must not reload a live microphone session.
    server: { proxy, watch: testing ? null : { ignored: ['**/docs/**', '**/tests/**'] } },
    preview: { proxy },
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    // Keep both vendor chunks behind the existing lazy 3D import. Changes
    // to seating or controls can reuse the cached engine and WebGL renderer.
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'three-core', test: /\/three\/build\/three\.core\.js$/ },
              { name: 'three-webgl', test: /\/three\/build\/three\.module\.js$/ },
            ],
          },
        },
      },
    },
    content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
    theme: {
      extend: {
        colors: {
          primary: "var(--primary)",
          "primary-hover": "var(--primary-hover)",
          surface: "var(--surface)",
          accent: "var(--accent)",
        },
        backgroundImage: {
          'cinema-gradient': "linear-gradient(to top, rgba(15, 23, 42, 1), rgba(15, 23, 42, 0))",
        }
      },
    },
    plugins: [
      react(), tailwindcss(),
      // Each Node test starts an SSR server. React adds browser dependencies
      // during configuration, so disable prebundling after its plugin runs.
      testing && {
        name: 'nex-ssr-tests',
        enforce: 'post',
        config(config) {
          config.optimizeDeps = { ...config.optimizeDeps, noDiscovery: true, include: [] }
        },
      },
    ],
  }
})
