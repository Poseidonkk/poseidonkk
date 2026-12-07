import { defineConfig } from 'vite';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));

// Páginas secundárias: todo arquivo frontend/<nome>.html (menos index.html e os que começam com "_") entra no build
// sozinho e aparece em pages.json, que o site e o painel admin leem para montar o menu de páginas.
// Nome no menu: <meta name="pk-nav-label" content="Sobre">; sem ele, usa o <title> (até o primeiro " · ").
const decode = (t) => t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
function secondaryPages() {
  return readdirSync(root)
    .filter((f) => f.endsWith('.html') && f !== 'index.html' && !f.startsWith('_') && /^[a-z0-9_-]+\.html$/.test(f))
    .sort()
    .map((file) => {
      const html = readFileSync(resolve(root, file), 'utf8');
      const id = file.slice(0, -5);
      const label = html.match(/<meta\s+name="pk-nav-label"\s+content="([^"]+)"/i)?.[1] || html.match(/<title>([^<]*)<\/title>/i)?.[1]?.split(' · ')[0] || id;
      return { id, label: decode(label).trim().slice(0, 40) || id, href: file, file };
    });
}
const publicList = () => secondaryPages().map(({ id, label, href }) => ({ id, label, href }));

function pagesJson() {
  return {
    name: 'pk-pages-json',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.split('?')[0].endsWith('/pages.json')) { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(publicList())); return; }
        next();
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'pages.json', source: JSON.stringify(publicList(), null, 2) });
    },
  };
}

// base './' faz o site funcionar em qualquer endereço do GitHub Pages
// (https://usuario.github.io/nome-do-repositorio/) sem precisar configurar nada.
export default defineConfig({
  base: './',
  plugins: [pagesJson()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: { input: { main: resolve(root, 'index.html'), ...Object.fromEntries(secondaryPages().map((p) => [p.id, resolve(root, p.file)])) } },
  },
});
