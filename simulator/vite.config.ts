import {defineConfig} from 'vite'

export default defineConfig({
  base: '/LightweightSmoothPath2D/',
  worker: {format: 'es'},
  server: {fs: {allow: ['.', '../src', '../examples']}},
})
