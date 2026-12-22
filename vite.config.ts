import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Relative base: the built site works from a domain root or any sub-folder.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1200 },
})
