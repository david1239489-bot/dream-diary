import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// base './' para que funcione publicado en GitHub Pages (en una subcarpeta)
// Dos páginas: Dream Diary (index.html) y Reino Salvaje (reino-salvaje/index.html)
export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        reino: fileURLToPath(new URL('./reino-salvaje/index.html', import.meta.url)),
      },
    },
  },
});
