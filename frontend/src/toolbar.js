// Barra de filtros da biblioteca: "Mais filtros" (só no celular) e a opção de ocultar comentários nos cards.
import { state, subscribe, featureOn } from './store.js';

const KEY = 'pk-comments';
const safeGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const safeSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* modo privado */ } };

// Comentários aparecem nos cards (prévia ao passar o mouse, trecho na lista) e no destaque, a não ser que
// o admin tenha desligado a prévia ou o visitante tenha escolhido ocultar. Na janela do jogo sempre aparecem.
export function initComments() {
  const root = document.documentElement;
  const btn = document.getElementById('commentsBtn');
  const allowed = featureOn('commentPreview');
  let show = safeGet(KEY) !== 'hide';
  const paint = () => {
    root.dataset.comments = allowed && show ? 'show' : 'hide';
    btn?.setAttribute('aria-pressed', String(show));
    btn?.setAttribute('data-tip', show ? 'Remove os comentários dos cards. Na janela do jogo eles continuam.' : 'Mostra de novo os comentários nos cards.');
  };
  paint();
  if (!btn) return;
  btn.hidden = !allowed;
  btn.addEventListener('click', () => { show = !show; safeSet(KEY, show ? 'show' : 'hide'); paint(); });
}

// No celular, gênero e etiqueta ficam recolhidos atrás de "Mais filtros"; abre sozinho se algum estiver ativo.
export function initMoreFilters() {
  const btn = document.getElementById('moreBtn');
  const box = document.getElementById('moreFilters');
  const count = document.getElementById('moreCount');
  if (!btn || !box) return;
  btn.hidden = false;
  const active = () => (state.genre ? 1 : 0) + (state.tag ? 1 : 0);
  const setOpen = (open) => { box.classList.toggle('is-open', open); btn.setAttribute('aria-expanded', String(open)); };
  const sync = () => {
    const n = active();
    count.hidden = n === 0;
    count.textContent = String(n);
    if (n) setOpen(true);
  };
  btn.addEventListener('click', () => setOpen(!box.classList.contains('is-open')));
  subscribe(sync);
  sync();
}
