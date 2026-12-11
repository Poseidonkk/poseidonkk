import { defineConfig } from 'vite';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gamesNoscript, gamesJsonLd } from './seo-list.js';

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


// Na hora de publicar, busca os jogos na API e coloca uma lista simples dentro do HTML da página inicial (SEO e prévias).
// Se a API não responder, usa public/games.json (o backup semanal). Sem nenhum dos dois, o build segue normalmente.
// O deploy-pages.yml roda todo dia, então jogos novos entram aqui sem você mexer no repositório.
const apiUrl = () => { try { return readFileSync(resolve(root, 'public/config.js'), 'utf8').match(/apiUrl:\s*"([^"]+)"/)?.[1] || ''; } catch { return ''; } };
async function loadGames() {
  const api = apiUrl();
  if (api) {
    try {
      const r = await fetch(`${api}/api/games?fresh=1`, { signal: AbortSignal.timeout(15000) });
      const d = await r.json();
      if (r.ok && Array.isArray(d) && d.length) return d;
    } catch { /* cai no backup */ }
  }
  try { return JSON.parse(readFileSync(resolve(root, 'public/games.json'), 'utf8')); } catch { return []; }
}
function bakeGames() {
  const SITE = 'https://poseidonkk.github.io/poseidonkk/';
  let games = null;
  return {
    name: 'pk-bake-games',
    apply: 'build',
    async transformIndexHtml(html, ctx) {
      if (!/index\.html$/.test(ctx.filename || '')) return html;
      try { // nunca derruba a publicação: sem a lista, o site sai igual ao de antes
        games ??= await loadGames();
        const list = gamesNoscript(games);
        if (!list) return html;
        return html
          .replace(/(<noscript>\s*<div class="wrap"><p class="notice">[^<]*<\/p><\/div>)(\s*<\/noscript>)/, (_, a, b) => `${a}${list}${b}`)
          .replace('</head>', () => `  ${gamesJsonLd(games, SITE)}\n${apiUrl() ? `  <link rel="alternate" type="application/rss+xml" title="Poseidonkk · opiniões" href="${apiUrl()}/api/feed.xml">\n` : ''}</head>`);
      } catch { return html; }
    },
  };
}

// base './' faz o site funcionar em qualquer endereço do GitHub Pages
// (https://usuario.github.io/nome-do-repositorio/) sem precisar configurar nada.
export default defineConfig({
  base: './',
  plugins: [pagesJson(), bakeGames()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: { input: { main: resolve(root, 'index.html'), ...Object.fromEntries(secondaryPages().map((p) => [p.id, resolve(root, p.file)])) } },
  },
});
