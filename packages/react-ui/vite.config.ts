import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

function emitStyleAssets(): Plugin {
  return {
    name: 'emit-style-assets',
    generateBundle() {
      for (const file of ['styles.css', 'tokens.css']) {
        this.emitFile({
          type: 'asset',
          fileName: file,
          source: readFileSync(
            fileURLToPath(new URL(`./src/styles/${file}`, import.meta.url)),
            'utf8'
          )
        });
      }
    }
  };
}

export default defineConfig({
  plugins: [react(), emitStyleAssets()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    minify: false,
    lib: {
      entry: 'src/index.ts',
      formats: ['es'],
      fileName: 'index',
      cssFileName: 'styles'
    },
    rollupOptions: {
      external: ['react', 'react-dom', 'react/jsx-runtime', 'lucide-react', '@floating-ui/react']
    }
  }
});
