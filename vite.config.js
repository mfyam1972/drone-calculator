import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = dirname(fileURLToPath(import.meta.url))

// Two independent apps share this repo:
//   /              → the existing drone battery/endurance calculator (index.html)
//   /tracker.html  → the BPE Interval Tracker (src/tracker)
// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(rootDir, 'index.html'),
        tracker: resolve(rootDir, 'tracker.html'),
      },
    },
  },
})
