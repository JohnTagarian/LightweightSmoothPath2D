import {defineConfig} from 'vite'

export default defineConfig({
  base: '/LightweightSmoothPath2D/',
  worker: {format: 'es'},
  build: {license: {fileName: 'third-party-licenses.md'}},
  server: {fs: {allow: ['.', '../src', '../examples']}},
})
