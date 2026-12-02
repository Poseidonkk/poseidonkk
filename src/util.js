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
  close: '<path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  out: '<path d="M7 17L17 7M9 7h8v8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  pause: '<path d="M8 5v14M16 5v14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
  play: '<path d="M8 5.5v13l11-6.5z"/>',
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
  abandoned: 'Abandonado',
  backlog: 'Na fila',
};

export const fmtRating = (n) => Number(n).toFixed(1).replace('.', ',');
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
export function img(src, { cls = '', fallbacks = [], eager = false } = {}) {
  if (!src) return null;
  const queue = fallbacks.filter(Boolean);
  const el = h('img', { class: cls, src, alt: '', loading: eager ? 'eager' : 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
  el.addEventListener('error', () => {
    const next = queue.shift();
    if (next) el.src = next;
    else el.remove();
  });
  return el;
}

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const excerpt = (text, max = 180) => {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};
