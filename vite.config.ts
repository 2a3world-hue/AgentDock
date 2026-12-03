import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
const backend = '127.0.0.1:' + (process.env.AGENTDOCK_PORT || '4317')
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    fs: {
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem}',
        '**/.git/**',
        '**/.agentdock/**',
        '**/*.sqlite*',
        '**/.worktrees/**',
      ],
    },
    proxy: { '/api': 'http://' + backend, '/ws': { target: 'ws://' + backend, ws: true } },
  },
  build: { outDir: 'dist/web', emptyOutDir: true },
})
