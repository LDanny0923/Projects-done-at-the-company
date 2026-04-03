import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'dev-config',
        configureServer(server) {
          server.middlewares.use('/api/config', (_req, res) => {
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ model: env.MODEL || 'gemini-2-flash' }))
          })
        },
      },
    ],
    server: {
      port: 3000,
      host: '0.0.0.0',
      proxy: {
        '/api-proxy': {
          target: 'https://api.tu-zi.com',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api-proxy/, ''),
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              proxyReq.setHeader('Authorization', `Bearer ${env.API_KEY}`)
            })
          },
        },
      },
    },
  }
})
