// Botão "voltar ao topo": aparece depois de rolar um pouco, fica translúcido quando a página está parada
// e volta ao normal ao mexer, tocar ou passar o mouse.

import { prefersReducedMotion } from './util.js';

const SHOW_AFTER = 600; // pixels rolados
const IDLE_MS = 2200;

export function initToTop() {
  const btn = document.getElementById('toTop');
  if (!btn) return;
  let idle = 0;
  let visible = false;

  const wake = () => {
    btn.classList.remove('is-idle');
    clearTimeout(idle);
    if (visible) idle = setTimeout(() => btn.classList.add('is-idle'), IDLE_MS);
  };
  const update = () => {
    const show = window.scrollY > SHOW_AFTER && !document.querySelector('dialog[open]');
    if (show !== visible) {
      visible = show;
      btn.classList.toggle('is-visible', show);
      btn.tabIndex = show ? 0 : -1;
      btn.setAttribute('aria-hidden', String(!show));
    }
    if (show) wake();
  };

  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update, { passive: true });
  btn.addEventListener('pointerenter', wake);
  btn.addEventListener('focus', wake);
  btn.addEventListener('pointerdown', wake);
  btn.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    btn.blur();
  });
  document.addEventListener('close', update, true); // fechou um modal
  update();
}
