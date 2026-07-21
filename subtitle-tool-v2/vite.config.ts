import { defineConfig, Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, writeFileSync, readdirSync } from 'fs'
import { resolve } from 'path'

function fixMapDepsPlugin(base: string): Plugin {
  const basePrefix = base.replace(/\/$/, '')
  return {
    name: 'fix-map-deps',
    enforce: 'post',
    async closeBundle() {
      const assetsDir = resolve(__dirname, 'dist/assets')
      try {
        const files = readdirSync(assetsDir).filter(f => f.endsWith('.js'))
        for (const file of files) {
          const filePath = resolve(assetsDir, file)
          let code = readFileSync(filePath, 'utf-8')
          if (code.includes('"assets/')) {
            code = code.replace(/"assets\//g, `"${basePrefix}/assets/`)
            writeFileSync(filePath, code)
          }
        }
      } catch {}
    }
  }
}

export default defineConfig({
  base: '/subtitle/',
  plugins: [react(), fixMapDepsPlugin('/subtitle/')],
  resolve: {
    dedupe: ['react', 'react-dom', 'react-router-dom'],
    extensions: ['.mjs', '.js', '.ts', '.jsx', '.tsx', '.json']
  },
    server: {
    port: 18080,
    strictPort: true,
    host: true,
    proxy: {
      '/api/translate': {
        target: 'http://localhost:19004',
        changeOrigin: true,
        rewrite: (path) => '/translate-subtitles'
      },
      '/api/transcribe': {
        target: 'http://localhost:19002',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/transcribe/, '/transcribe'),
        timeout: 600000,  // 10 分钟超时（Whisper CPU 推理慢）
      },
      '/api/backend': {
        target: 'http://localhost:19003',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/backend/, '')
      }
    }
  }
})