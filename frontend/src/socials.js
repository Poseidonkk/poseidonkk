// Redes sociais no rodapé. Só aparecem os links cadastrados no painel admin;
// sem nenhum link, o bloco inteiro fica escondido. Os desenhos são simplificados (24x24).

import { h } from './util.js';

const GLYPHS = {
  youtube: '<rect x="2.5" y="5.5" width="19" height="13" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 9.2v5.6l5-2.8z"/>',
  twitch: '<path d="M5 3h15v11l-4 4h-4l-3 3v-3H5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M15 7.5v4M11 7.5v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  kick: '<path d="M5 4h4v5l4-5h5l-5.5 6.5L18 20h-5l-4-6v6H5z"/>',
  instagram: '<rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17" cy="7" r="1.2"/>',
  tiktok: '<path d="M14 4v10.2a3.6 3.6 0 1 1-3.6-3.6M14 4c.3 2.6 2 4.2 4.6 4.4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  x: '<path d="M5 4.5l14 15M19 4.5l-14 15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  facebook: '<path d="M14 21v-8h2.7l.5-3.2H14V7.9c0-.9.4-1.6 1.7-1.6h1.6V3.5c-.3 0-1.3-.2-2.4-.2-2.5 0-4 1.5-4 4.1v2.4H8v3.2h2.9V21z"/>',
  threads: '<path d="M16.6 11.2c-.3-3-2-4.6-4.7-4.6-2.6 0-4.4 1.9-4.4 5.4s1.8 5.4 4.6 5.4c2.2 0 3.7-1.2 3.7-2.9 0-1.9-1.8-2.8-4-2.8-1.3 0-2.2.5-2.2 1.4 0 .8.7 1.3 1.7 1.3 1.7 0 2.9-1.2 2.9-3.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  bluesky: '<path d="M12 11.2C10.8 8.8 7.7 5 4.9 4.7 3.4 4.6 3.4 6.2 3.7 8.200c.5 3 2.3 3.8 4.8 3.6-2.7.5-4.1 1.8-2.5 4 2.6 3.2 4.8-.2 6-3.2 1.2 3 3.4 6.4 6 3.2 1.6-2.2.2-3.5-2.5-4 2.5.2 4.3-.6 4.8-3.6.3-2 .3-3.6-1.2-3.5-2.8.3-5.9 4.1-7.1 6.500z"/>',
  discord: '<path d="M7 6.5c1.6-.8 3.2-1.2 5-1.200s3.4.4 5 1.200c1.6 2.6 2.5 5.4 2.7 8.5-1.3 1-2.7 1.6-4.2 2l-.9-1.600M7 6.500C5.4 9.1 4.5 11.9 4.3 15c1.3 1 2.7 1.6 4.2 2l.9-1.600M8.5 16.200c2.3.7 4.7.7 7 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="9.3" cy="11.8" r="1.3"/><circle cx="14.7" cy="11.8" r="1.3"/>',
  telegram: '<path d="M21 4L3.5 11l5 1.800L10 19l3-3.8 4.5 3.300z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8.5 12.800L21 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  steam: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="15.2" cy="9.6" r="2.6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.5 13l5 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="9.5" cy="15.4" r="1.8" fill="none" stroke="currentColor" stroke-width="2"/>',
  github: '<path d="M9 19c-4 1.2-4-2-6-2.500m12 4.500v-3.100c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.3 4.3 0 0 0-.1-3.200s-1-.3-3.4 1.300a11.7 11.7 0 0 0-6.2 0C6.6 3.2 5.6 3.5 5.6 3.500a4.3 4.3 0 0 0-.1 3.200A4.6 4.6 0 0 0 4.2 9.900c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  reddit: '<ellipse cx="12" cy="14" rx="7.5" ry="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9.5" cy="13.5" r="1.2"/><circle cx="14.5" cy="13.5" r="1.2"/><path d="M10 16.500c1.2.7 2.8.7 4 0M12 9l1-4 4 1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  spotify: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7.5 9.800c3.2-1 6.5-.7 9 .8M8 12.800c2.6-.7 5-.5 7.3.8M8.6 15.600c2-.5 3.8-.3 5.6.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  linkedin: '<rect x="3.5" y="3.5" width="17" height="17" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10.500V16M8 7.800v.1M11.5 16v-5.500M11.5 12.500c0-1.3 1-2.2 2.3-2.2 1.4 0 2.2.9 2.2 2.400V16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  email: '<rect x="3" y="5.5" width="18" height="13" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 8l8 5.500L20 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  website: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9S14.5 18.4 12 21c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
};

const NAMES = {
  youtube: 'YouTube', twitch: 'Twitch', kick: 'Kick', instagram: 'Instagram', tiktok: 'TikTok', x: 'X', facebook: 'Facebook',
  threads: 'Threads', bluesky: 'Bluesky', discord: 'Discord', telegram: 'Telegram', steam: 'Steam', github: 'GitHub',
  reddit: 'Reddit', spotify: 'Spotify', linkedin: 'LinkedIn', email: 'E-mail', website: 'Site',
};

function glyph(network) {
  const t = document.createElement('template');
  t.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">${GLYPHS[network] || GLYPHS.website}</svg>`;
  return t.content.firstChild;
}

export function renderSocials(roots, socials) {
  const targets = [].concat(roots).filter(Boolean);
  const list = (Array.isArray(socials) ? socials : []).filter((s) => s && GLYPHS[s.network] && (s.network === 'email' ? /^mailto:[^\s@]+@[^\s@]+$/i : /^https?:\/\//i).test(s.url || ''));
  // Atalhos "Redes" (cabeçalho, menu do celular) e a faixa do topo só existem se houver links.
  document.querySelectorAll('[data-needs-socials]').forEach((el) => { el.hidden = list.length === 0; });
  const sameCount = {};
  for (const s of list) sameCount[s.network] = (sameCount[s.network] || 0) + 1;
  const make = () => list.map((s) => {
    const name = s.label || NAMES[s.network];
    const mail = s.network === 'email';
    const title = mail ? (s.label ? name : `E-mail (${s.url.replace(/^mailto:/i, '')})`)
      : sameCount[s.network] > 1 && !s.label ? `${name} (${new URL(s.url).pathname.replace(/\/$/, '') || new URL(s.url).host})` : name;
    return h('a', { class: 'social', href: s.url, ...(mail ? {} : { target: '_blank', rel: 'noopener noreferrer me' }), 'aria-label': title, title }, glyph(s.network), s.label && h('span', null, s.label));
  });
  for (const root of targets) {
    root.replaceChildren(...make());
    root.hidden = list.length === 0;
  }
}
