import { defineConfig } from 'vite'

export default defineConfig({
  base: '/fighter-jet-skyforce/',
  build: {
    target: 'es2020',
    sourcemap: false,
  },
  server: {
    host: true,
  },
})
