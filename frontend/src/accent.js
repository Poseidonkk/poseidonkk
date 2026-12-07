// Seletor de cor de destaque. A cor escolhida troca só as variáveis de destaque; fundo, texto e temas continuam iguais.
// A escolha fica no navegador do visitante. O painel admin pode desligar o recurso (aí tudo volta ao padrão).

import { h, icon } from './util.js';
import { state } from './store.js';
import { glowAvailable, getGlowLevel, setGlowLevel, glowOn } from './glow.js';

const KEY = 'pk-accent';
const CACHE = 'pk-accent-vars';
const THEME_EVENT = 'pk-theme';

// dark/light = cor principal em cada tema; hiDark/hiLight = cor de realce (textos pequenos, ícones, fim dos degradês).
const PALETTES = [
  { id: 'default', name: 'Padrão', dark: '#1f63e8', light: '#1456d8', hiDark: '#5ce1ff', hiLight: '#097095' },
  { id: 'violet', name: 'Violeta', dark: '#7c5cff', light: '#5b3bd6', hiDark: '#b9a5ff', hiLight: '#5b3bd6' },
  { id: 'pink', name: 'Rosa', dark: '#e8438a', light: '#c42370', hiDark: '#ff9cc7', hiLight: '#b81f63' },
  { id: 'red', name: 'Vermelho', dark: '#e5484d', light: '#c52f34', hiDark: '#ff9a9e', hiLight: '#b3262b' },
  { id: 'orange', name: 'Laranja', dark: '#f0762a', light: '#c85a12', hiDark: '#ffb98a', hiLight: '#a84a0c' },
  { id: 'amber', name: 'Âmbar', dark: '#f2b01e', light: '#a87100', hiDark: '#ffd978', hiLight: '#8a5d00' },
  { id: 'green', name: 'Verde', dark: '#22b573', light: '#0f8a56', hiDark: '#7df0b8', hiLight: '#0d7a4b' },
  { id: 'teal', name: 'Turquesa', dark: '#14b8c4', light: '#0c8790', hiDark: '#7bf2f8', hiLight: '#09717a' },
];

const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const rgba = (hex, a) => `rgba(${hexToRgb(hex).join(', ')}, ${a})`;
function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
// Texto sobre a cor: branco ou escuro, o que tiver mais contraste.
const fgOn = (hex) => (1.05 / (luminance(hex) + 0.05) >= 3.2 ? '#ffffff' : '#07101f');

function varsFor(p, theme) {
  const light = theme === 'light';
  const accent = light ? p.light : p.dark;
  const hi = light ? p.hiLight : p.hiDark;
  return {
    '--accent': accent,
    '--accent-fg': fgOn(accent),
    '--accent-glow': rgba(accent, light ? 0.35 : 0.5),
    '--highlight': hi,
    '--cyan': light ? p.hiLight : p.hiDark,
    '--link': light ? p.hiLight : p.hiDark, // texto: precisa de contraste 4,5:1 sobre o fundo claro
    '--bg-glow': rgba(p.dark, light ? 0.1 : theme === 'amoled' ? 0.12 : 0.2),
    '--shadow-lift': light
      ? `0 18px 38px rgba(10, 20, 48, 0.22), 0 0 24px ${rgba(accent, 0.22)}`
      : `0 18px 40px rgba(0, 0, 0, 0.55), 0 0 28px ${rgba(accent, 0.3)}`,
  };
}
const ALL_VARS = Object.keys(varsFor(PALETTES[0], 'dark'));

const root = document.documentElement;
const themeOf = () => root.dataset.theme || 'dark';
const safeGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const safeSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* modo privado */ } };
const safeDel = (k) => { try { localStorage.removeItem(k); } catch { /* modo privado */ } };

function clear() { ALL_VARS.forEach((v) => root.style.removeProperty(v)); }

function apply(p) {
  if (!p || p.id === 'default') return clear();
  const vars = varsFor(p, themeOf());
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
}

// Guarda as variáveis prontas dos dois grupos de tema; o script do <head> usa isso para pintar sem piscar.
function cache(p) {
  if (!p || p.id === 'default') return safeDel(CACHE);
  safeSet(CACHE, JSON.stringify({ dark: varsFor(p, 'dark'), amoled: varsFor(p, 'amoled'), light: varsFor(p, 'light') }));
}

export function initAccent(enabled) {
  const wrap = document.getElementById('accent');
  if (!wrap) return;
  if (!enabled) {
    wrap.hidden = true;
    clear();
    safeDel(KEY);
    safeDel(CACHE);
    return;
  }
  wrap.hidden = false;

  const btn = wrap.querySelector('.accent__btn');
  const pop = wrap.querySelector('.accent__pop');
  let current = PALETTES.find((p) => p.id === safeGet(KEY)) || PALETTES[0];

  const swatches = PALETTES.map((p) =>
    h('button', {
      type: 'button', class: 'swatch', role: 'radio', 'aria-checked': 'false', title: p.name, 'aria-label': p.name,
      style: `--sw:${p.dark}`, dataset: { id: p.id },
      onclick: () => choose(p),
    }, icon('check', 14)),
  );
  const label = h('span', { class: 'accent__name' });
  // Barra de intensidade do fundo em degradê (só na página inicial, onde existe o destaque, e se o admin deixou ligada).
  const showLevel = glowAvailable() && !!document.getElementById('hero');
  const range = h('input', { type: 'range', class: 'accent__range', min: '0', max: '100', step: '1', 'aria-label': 'Intensidade do fundo em degradê' });
  const pct = h('output', { class: 'accent__pct' });
  const level = showLevel && h('div', { class: 'accent__level' },
    h('p', { class: 'accent__title' }, 'Intensidade do fundo'),
    h('div', { class: 'accent__rangeRow' }, range, pct));
  const paintLevel = () => {
    const v = Number(range.value);
    range.style.setProperty('--pct', `${v}%`);
    pct.textContent = `${v}%`;
    range.setAttribute('aria-valuetext', v === 0 ? '0%, intensidade original' : `${v}%`);
    level.classList.toggle('is-off', !glowOn());
  };
  if (level) {
    range.value = String(getGlowLevel());
    range.addEventListener('input', () => { setGlowLevel(Number(range.value)); paintLevel(); });
    window.addEventListener('pk-glow-toggled', paintLevel);
    paintLevel();
  }
  pop.replaceChildren(
    h('p', { class: 'accent__title' }, 'Cor de destaque'),
    h('div', { class: 'accent__grid', role: 'radiogroup', 'aria-label': 'Cor de destaque' }, swatches),
    label,
    level || null,
  );

  function paint() {
    swatches.forEach((s) => s.setAttribute('aria-checked', String(s.dataset.id === current.id)));
    label.textContent = current.id === 'default' ? 'Cor original do site' : current.name;
    btn.style.setProperty('--sw', current.dark);
    btn.classList.toggle('is-custom', current.id !== 'default');
  }
  function choose(p) {
    current = p;
    safeSet(KEY, p.id);
    cache(p);
    apply(p);
    paint();
  }

  apply(current);
  cache(current);
  paint();
  window.addEventListener(THEME_EVENT, () => apply(current));

  // Abre ao passar o mouse (com mouse) ou ao clicar/tocar; fecha com Esc, clique fora ou ao sair do mouse.
  let hoverTimer = 0;
  let pinned = false;
  let dragging = false; // arrastando a barra: o painel não fecha mesmo que o mouse saia dele
  const closeDelay = () => Math.round((Number(state.collapseDelays?.accent) || 0.8) * 1000);
  const setOpen = (open) => {
    wrap.classList.toggle('is-open', open);
    btn.setAttribute('aria-expanded', String(open));
    if (!open) pinned = false;
  };
  btn.addEventListener('click', () => { pinned = !wrap.classList.contains('is-open') || !pinned; setOpen(pinned); });
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  wrap.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && fine.matches) { clearTimeout(hoverTimer); setOpen(true); } });
  wrap.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'mouse' || pinned || dragging) return;
    hoverTimer = setTimeout(() => setOpen(false), closeDelay());
  });
  range.addEventListener('pointerdown', () => { dragging = true; });
  addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false;
    if (e.pointerType === 'mouse' && !pinned && !wrap.matches(':hover')) hoverTimer = setTimeout(() => setOpen(false), closeDelay());
  });
  document.addEventListener('pointerdown', (e) => { if (!wrap.contains(e.target)) setOpen(false); });
  wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape' && wrap.classList.contains('is-open')) { setOpen(false); btn.focus(); } });
}

export { THEME_EVENT };
