// Funções utilitárias. Todo conteúdo vindo da API entra na página como TEXTO
// (nunca innerHTML), então comentários ou nomes com HTML não executam nada.

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

// Ícones: strings fixas escritas aqui, nunca dados externos.
const ICONS = {
  heart: '<path d="M12 21s-7-4.4-9.3-9A5.3 5.3 0 0 1 12 6.6 5.3 5.3 0 0 1 21.3 12C19 16.6 12 21 12 21z"/>',
  star: '<path d="M12 2l3 6.9 7.5.7-5.7 5 1.7 7.4L12 18l-6.5 4 1.7-7.4-5.7-5 7.5-.7z"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  close: '<path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  out: '<path d="M7 17L17 7M9 7h8v8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  pause: '<path d="M8 5v14M16 5v14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
  play: '<path d="M8 5.5v13l11-6.5z"/>',
  dice: '<rect x="3.5" y="3.5" width="17" height="17" rx="4.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8.5" cy="8.5" r="1.5"/><circle cx="15.5" cy="8.5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="8.5" cy="15.5" r="1.5"/><circle cx="15.5" cy="15.5" r="1.5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.9-.9 1.9-1.8 0-.5-.2-.9-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4C21 6.4 17 3 12 3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="7.5" cy="11" r="1.3"/><circle cx="10.5" cy="7" r="1.3"/><circle cx="15" cy="7.5" r="1.3"/>',
  up: '<path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  gift: '<path d="M4 11h16v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM3 7.5h18V11H3zM12 7.5V21" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 7.5C10 7.500 7.500 7 7.500 5.200a2 2 0 0 1 3.500-1.300C11.700 4.700 12 6 12 7.500zm0 0c2 0 4.500-.5 4.500-2.300a2 2 0 0 0-3.500-1.300C12.300 4.700 12 6 12 7.500z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  'chev-l': '<path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  'chev-r': '<path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
};
export function icon(name, size = 14) {
  const t = document.createElement('template');
  t.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;
  return t.content.firstChild;
}

export const STATUS_LABEL = {
  completed: 'Finalizado',
  playing: 'Em andamento',
  occasional: 'Ocasional',
  abandoned: 'Abandonado',
  backlog: 'Na fila',
  wishlist: 'Lista de desejos',
};

// Notas inteiras não levam vírgula (0, 8, 10); as quebradas levam uma casa (8,5).
export const fmtRating = (n) => { const v = Number(n); return Number.isInteger(v) ? String(v) : v.toFixed(1).replace('.', ','); };
// Médias e totais de estatística mantêm sempre uma casa (7,0).
export const fmtAvg = (n) => Number(n).toFixed(1).replace('.', ',');
export const fmtHours = (n) => `${String(Math.round(n * 10) / 10).replace('.', ',')} h`;

const dateFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const fmtDate = (iso) => (iso ? dateFmt.format(new Date(`${iso}T00:00:00Z`)).replace(/\./g, '') : '');
export const yearOf = (iso) => (iso ? iso.slice(0, 4) : '');

export const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function hue(game) {
  if (Number.isFinite(game.hue)) return game.hue; // só usado nos jogos de demonstração
  let n = 0;
  for (const ch of String(game.name)) n = (n * 31 + ch.charCodeAt(0)) % 360;
  return n;
}

export const artEl = (game) => h('div', { class: 'art', style: `--h:${hue(game)}` });

// Imagem larga de alta resolução da Steam (para hero e modal); cai para a header_image.
export function heroSrc(game) {
  return game.steam_app_id
    ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${game.steam_app_id}/library_hero.jpg`
    : game.header_image || game.cover_image || null;
}

// Cria <img> que se remove sozinha se falhar, deixando a capa gerada aparecer por baixo.
// "fallbacks" são tentados em ordem antes de desistir.
// Imagens otimizadas: as capas da Steam são grandes (centenas de KB). Com este recurso ligado, elas passam por um
// serviço gratuito de redimensionamento (images.weserv.nl) que entrega o tamanho certo em WebP. Se falhar, volta à original.
let optimizeOn = false;
export const setOptimizeImages = (on) => { optimizeOn = !!on; };
const STEAM_IMG = /^https:\/\/[a-z0-9.-]+\.(steamstatic\.com|akamaihd\.net)\//i;
export function resized(url, w) {
  if (!optimizeOn || !url || !STEAM_IMG.test(url)) return url;
  return `https://images.weserv.nl/?url=${encodeURIComponent(url.replace(/^https:\/\//, ''))}&w=${w}&we&output=webp&q=78`;
}

// w = largura (em px) mostrada na tela; gera também a versão 2x para telas de alta densidade.
export function img(src, { cls = '', fallbacks = [], eager = false, w = 0, sizes = '' } = {}) {
  if (!src) return null;
  const queue = fallbacks.filter(Boolean);
  const opt = w && resized(src, w) !== src;
  const el = h('img', {
    class: cls, src: opt ? resized(src, w) : src, alt: '', loading: eager ? 'eager' : 'lazy', decoding: 'async', referrerpolicy: 'no-referrer',
    srcset: opt ? `${resized(src, w)} ${w}w, ${resized(src, w * 2)} ${w * 2}w` : null, sizes: opt ? (sizes || `${w}px`) : null,
  });
  let original = opt; // ainda não tentou a imagem original
  // Aparece suavemente quando carrega (a capa gerada fica por baixo enquanto isso).
  el.classList.add('img-fade');
  el.addEventListener('load', () => el.classList.add('is-in'), { once: true });
  el.addEventListener('error', () => {
    if (original) { original = false; el.removeAttribute('srcset'); el.removeAttribute('sizes'); el.src = src; return; } // otimizada falhou: usa a original
    const next = queue.shift();
    if (next) el.src = next;
    else el.remove();
  });
  if (el.complete && el.naturalWidth > 0) el.classList.add('is-in');
  return el;
}

// Movimento reduzido: vale a configuração do sistema OU o botão "Reduzir animações" do rodapé do site.
export const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduce';
export const prefersReducedMotion = reduceMotion;

export const excerpt = (text, max = 180) => {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

// Data da última alteração na biblioteca: o maior updated_at (ou created_at) entre os jogos. As datas do banco vêm em UTC.
export function lastUpdated(games = []) {
  let best = '';
  for (const g of games) {
    const v = String(g?.updated_at || g?.created_at || '');
    if (v > best) best = v;
  }
  const d = new Date(best.includes('T') ? best : `${best.replace(' ', 'T')}Z`);
  return best && !Number.isNaN(d.getTime()) ? d : null;
}
