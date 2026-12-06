import { reduceMotion } from './util.js';
// Tema (escuro, AMOLED, claro) e layout dos cards, salvos no navegador.

const THEME_COLORS = { dark: '#070B14', amoled: '#000000', light: '#F3F6FC' };

function safeGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function safeSet(key, value) {
  try { localStorage.setItem(key, value); } catch { /* modo privado */ }
}

export function initTheme() {
  const logo = document.getElementById('brandLogo');
  const buttons = document.querySelectorAll('[data-theme-btn]');

  let fadeTimer;
  const apply = (theme, animate = false) => {
    if (animate && !reduceMotion()) {
      document.documentElement.classList.add('theme-fade'); // transição só durante a troca (não pesa no resto do tempo)
      clearTimeout(fadeTimer);
      fadeTimer = setTimeout(() => document.documentElement.classList.remove('theme-fade'), 380);
    }
    document.documentElement.dataset.theme = theme;
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeBtn === theme)));
    // No tema claro a logo sem brilho fica mais nítida.
    logo.src = theme === 'light' ? './logo-flat.png' : './logo.png';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme]);
    window.dispatchEvent(new Event('pk-theme')); // o seletor de cor reaplica as variáveis do novo tema
  };

  apply(document.documentElement.dataset.theme || 'dark');
  buttons.forEach((b) =>
    b.addEventListener('click', () => {
      safeSet('pk-theme', b.dataset.themeBtn);
      apply(b.dataset.themeBtn, true);
    }),
  );
}

export function savedLayout() {
  const v = safeGet('pk-layout');
  return v === 'list' || v === 'covers' ? v : 'grid';
}
export function saveLayout(layout) {
  safeSet('pk-layout', layout);
}
