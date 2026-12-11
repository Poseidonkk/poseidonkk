// Seletor de cor de destaque. A cor escolhida troca só as variáveis de destaque; fundo, texto e temas continuam iguais.
// A escolha fica no navegador do visitante. O painel admin pode desligar o recurso (aí tudo volta ao padrão).

import { h, icon } from './util.js';
import { state } from './store.js';
import { motionReduced, toggleMotion } from './a11y.js';
import { glowAvailable, getGlowLevel, setGlowLevel, glowOn, getGlowMotion, setGlowMotion, glowMotionModes, glowMotionLocked } from './glow.js';

const KEY = 'pk-accent';
const CACHE = 'pk-accent-vars';
const THEME_EVENT = 'pk-theme';

// Em ordem de espectro (vermelho → rosa); o "Padrão" é o azul do site. dark/light = cor principal em cada tema; hiDark/hiLight = cor de realce (textos pequenos, ícones, fim dos degradês).
const PALETTES = [
  { id: 'red', name: 'Vermelho', dark: '#e5484d', light: '#c52f34', hiDark: '#ff9a9e', hiLight: '#b3262b' },
  { id: 'orange', name: 'Laranja', dark: '#f0762a', light: '#c85a12', hiDark: '#ffb98a', hiLight: '#a84a0c' },
  { id: 'amber', name: 'Âmbar', dark: '#f2b01e', light: '#a87100', hiDark: '#ffd978', hiLight: '#8a5d00' },
  { id: 'lime', name: 'Lima', dark: '#8fd14f', light: '#4d8a0f', hiDark: '#c6f28f', hiLight: '#3f7409' },
  { id: 'green', name: 'Verde', dark: '#22b573', light: '#0f8a56', hiDark: '#7df0b8', hiLight: '#0d7a4b' },
  { id: 'teal', name: 'Turquesa', dark: '#14b8c4', light: '#0c8790', hiDark: '#7bf2f8', hiLight: '#09717a' },
  { id: 'sky', name: 'Céu', dark: '#2fa8ff', light: '#0b6fc2', hiDark: '#8fd3ff', hiLight: '#075a9e' },
  { id: 'default', name: 'Padrão', dark: '#1f63e8', light: '#1456d8', hiDark: '#5ce1ff', hiLight: '#097095' },
  { id: 'indigo', name: 'Índigo', dark: '#5b6cff', light: '#3c4bd0', hiDark: '#a3acff', hiLight: '#3441c0' },
  { id: 'violet', name: 'Violeta', dark: '#7c5cff', light: '#5b3bd6', hiDark: '#b9a5ff', hiLight: '#5b3bd6' },
  { id: 'magenta', name: 'Magenta', dark: '#c24de0', light: '#9a2bb8', hiDark: '#e6a0f5', hiLight: '#8a24a6' },
  { id: 'pink', name: 'Rosa', dark: '#e8438a', light: '#c42370', hiDark: '#ff9cc7', hiLight: '#b81f63' },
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
    '--media-accent': p.hiDark, // cor de destaque clara para selos sobre as capas (fundo escuro em qualquer tema)
    '--link': light ? p.hiLight : p.hiDark, // texto: precisa de contraste 4,5:1 sobre o fundo claro
    '--bg-glow': rgba(p.dark, light ? 0.1 : theme === 'amoled' ? 0.12 : 0.2),
    '--shadow-lift': light
      ? `0 18px 38px rgba(10, 20, 48, 0.22), 0 0 24px ${rgba(accent, 0.22)}`
      : `0 18px 40px rgba(0, 0, 0, 0.55), 0 0 28px ${rgba(accent, 0.3)}`,
  };
}
const ALL_VARS = Object.keys(varsFor(PALETTES.find((p) => p.id === 'default'), 'dark'));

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
  const DEFAULT = PALETTES.find((p) => p.id === 'default');
  let current = PALETTES.find((p) => p.id === safeGet(KEY)) || DEFAULT;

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
  // Movimento do fundo: parado, acompanhando o cursor (só com mouse) ou pulsando. Com "reduzir movimento" fica parado e o controle some.
  const MODE_LABEL = { still: 'Parado', cursor: 'Cursor', pulse: 'Pulsação' };
  const motionBtns = glowMotionModes().map((m) => h('button', { type: 'button', dataset: { mode: m }, 'aria-pressed': 'false', onclick: () => { setGlowMotion(m); paintMotion(); } }, MODE_LABEL[m]));
  const motion = showLevel && h('div', { class: 'accent__motion', hidden: glowMotionLocked() },
    h('p', { class: 'accent__title' }, 'Movimento do fundo'),
    h('div', { class: 'mseg', role: 'group', 'aria-label': 'Movimento do fundo' }, motionBtns));
  const paintMotion = () => { const cur = getGlowMotion(); motionBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === cur))); };
  const level = showLevel && h('div', { class: 'accent__level' },
    h('p', { class: 'accent__title' }, 'Intensidade do fundo'),
    h('div', { class: 'accent__rangeRow' }, range, pct),
    motion || null);
  if (motion) paintMotion();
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
  // Mesmo botão do rodapé: desliga animações, rolagem suave e carrossel automático (a página recarrega).
  const reduced = motionReduced();
  const reduce = h('button', {
    type: 'button', class: 'accent__reduce', 'aria-pressed': String(reduced),
    title: reduced ? 'Volta a ligar as animações, a rolagem suave e o carrossel automático' : 'Desliga animações, rolagem suave e o carrossel automático',
    onclick: toggleMotion,
  }, h('span', { class: 'accent__reduceTxt' }, 'Reduzir animações'), h('span', { class: 'mini-switch', 'aria-hidden': 'true' }));
  window.addEventListener('pk-motion', () => {
    const on = motionReduced();
    if (motion) motion.hidden = glowMotionLocked();
    reduce.setAttribute('aria-pressed', String(on));
    reduce.title = on ? 'Volta a ligar as animações, a rolagem suave e o carrossel automático' : 'Desliga animações, rolagem suave e o carrossel automático';
  });
  pop.replaceChildren(
    h('p', { class: 'accent__title' }, 'Cor de destaque'),
    h('div', { class: 'accent__grid', role: 'radiogroup', 'aria-label': 'Cor de destaque' }, swatches),
    label,
    ...[level, reduce].filter(Boolean), // replaceChildren(null) escreveria o texto "null" (era o que aparecia fora da página inicial)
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
    else { fit(); requestAnimationFrame(fit); setTimeout(fit, 320); } // o menu do celular ainda pode estar se movendo
  };
  // Se o painel passar da borda de baixo (celular: o botão fica dentro do menu), sobe o suficiente para a barra de intensidade ficar à vista.
  const fit = () => {
    pop.style.top = '';
    pop.style.maxHeight = '';
    const margin = 12;
    const r = pop.getBoundingClientRect(); // o painel pode estar posicionado em relação ao menu do celular, por isso mede ele mesmo
    const over = r.bottom - (innerHeight - margin);
    if (over <= 0) return;
    const shift = Math.min(over, Math.max(0, r.top - margin));
    pop.style.top = `calc(100% + 10px - ${shift}px)`;
    pop.style.maxHeight = `${innerHeight - margin * 2}px`;
    pop.style.overflowY = 'auto';
  };
  addEventListener('resize', () => { if (wrap.classList.contains('is-open')) fit(); });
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
