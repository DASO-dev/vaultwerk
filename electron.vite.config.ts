import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

// Im fertigen Build darf die Oberfläche nur eigene Dateien laden, nichts aus dem Internet.
const csp = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: vault:; frame-src vault:; font-src 'self' schrift:"

export default defineConfig({
  main: {},
  // Zwei getrennte Brücken: die volle für die eigenen Fenster und eine kleine für installierte Plugins
  preload: { build: { rollupOptions: { input: { index: 'src/preload/index.ts', plugin: 'src/preload/plugin.ts' } } } },
  renderer: {
    plugins: [
      react(),
      {
        name: 'csp',
        apply: 'build',
        transformIndexHtml: () => [
          { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: csp }, injectTo: 'head-prepend' }
        ]
      }
    ]
  }
})
