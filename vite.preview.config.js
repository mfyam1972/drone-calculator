// One-off config: bundle the tracker into a single self-contained HTML file
// (all JS/CSS inlined) for a zero-install hosted preview. Not part of the app
// build — used only to generate a shareable demo.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [react(), viteSingleFile()],
  build: {
    outDir: 'dist-preview',
    rollupOptions: { input: resolve(rootDir, 'tracker.html') },
  },
})
