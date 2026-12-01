import { defineConfig } from 'vite';

// base './' faz o site funcionar em qualquer endereço do GitHub Pages
// (https://usuario.github.io/nome-do-repositorio/) sem precisar configurar nada.
export default defineConfig({
  base: './',
  build: { outDir: 'dist', sourcemap: false },
});
