// Dica de primeira visita: aponta para o botão do fundo em degradê (no celular, para o botão de menu, onde ele fica).
// Aparece uma única vez por navegador e some sozinha: depois de alguns segundos, ao rolar até o destaque sair da tela,
// ao tocar no botão, com Esc ou no "Entendi".
import { featureOn } from './store.js';
import { h, reduceMotion } from './util.js';

const SEEN = 'pk-glow-tip';
const SHOW_AFTER = 1800; // ms: deixa o destaque aparecer primeiro
const VISIBLE_FOR = 11000;

const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* modo privado */ } };
const shown = (el) => !!el && !el.hidden && el.getClientRects().length > 0;

export function initGlowTip() {
  if (!featureOn('bgGlow') || get(SEEN)) return;
  const hero = document.getElementById('hero');
  if (!hero || hero.hidden) return;

  setTimeout(() => {
    const glowBtn = document.getElementById('glowBtn');
    const menuBtn = document.getElementById('menuBtn');
    const target = shown(glowBtn) ? glowBtn : shown(menuBtn) ? menuBtn : null;
    const r0 = hero.getBoundingClientRect();
    if (!target || r0.bottom <= 0 || r0.top >= innerHeight) return; // destaque fora da tela: não mostra (e não gasta a única chance)
    const viaMenu = target === menuBtn;

    set(SEEN, '1');
    const close = h('button', { type: 'button', class: 'tip__ok' }, 'Entendi');
    const tip = h('div', { class: 'tip', role: 'status' },
      h('span', { class: 'tip__arrow', 'aria-hidden': 'true' }),
      h('strong', { class: 'tip__title' }, 'Novo: fundo com as cores do jogo'),
      h('p', { class: 'tip__text' }, viaMenu
        ? 'O fundo agora acompanha o jogo em destaque. Abra o menu e use o botão ✦ do grupo Tema para ligar ou desligar.'
        : 'O fundo agora acompanha o jogo em destaque. Use este botão para ligar ou desligar quando quiser.'),
      close);
    document.body.append(tip);

    const place = () => {
      const r = target.getBoundingClientRect();
      const vw = document.documentElement.clientWidth; // sem a barra de rolagem
      const w = Math.min(300, vw - 24);
      tip.style.width = `${w}px`;
      const left = Math.min(Math.max(12, r.left + r.width / 2 - w / 2), vw - w - 20);
      tip.style.left = `${left}px`;
      tip.style.top = `${r.bottom + 14}px`;
      tip.style.setProperty('--arrow', `${Math.min(w - 22, Math.max(22, r.left + r.width / 2 - left))}px`);
    };
    place();
    requestAnimationFrame(() => tip.classList.add('is-in'));

    let done = false;
    const stop = () => {
      if (done) return;
      done = true;
      clearTimeout(timer); io.disconnect();
      removeEventListener('resize', place); removeEventListener('keydown', onKey); removeEventListener('pk-glow-toggled', stop);
      target.removeEventListener('click', stop);
      tip.classList.remove('is-in');
      if (reduceMotion()) tip.remove(); else setTimeout(() => tip.remove(), 220);
    };
    const onKey = (e) => { if (e.key === 'Escape') stop(); };
    const timer = setTimeout(stop, VISIBLE_FOR);
    // Destaque saiu da tela (a página rolou o bastante): a dica vai embora.
    const io = new IntersectionObserver((es) => { if (!es[0].isIntersecting) stop(); }, { threshold: 0 });
    io.observe(hero);
    close.addEventListener('click', stop);
    target.addEventListener('click', stop);
    addEventListener('resize', place);
    addEventListener('keydown', onKey);
    addEventListener('pk-glow-toggled', stop);
  }, SHOW_AFTER);
}
