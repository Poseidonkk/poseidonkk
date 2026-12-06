// "Jogando agora": linha com os jogos em andamento. Some se não houver nenhum.

import { h, icon, img, artEl, fmtHours, STATUS_LABEL, prefersReducedMotion } from './util.js';

export function renderShelf(section, row, games) {
  const list = games
    .filter((g) => g.status === 'playing')
    .sort((a, b) => String(b.started_at || '').localeCompare(String(a.started_at || '')) || b.id - a.id);
  if (!list.length) {
    section.hidden = true;
    return;
  }
  row.replaceChildren(
    ...list.map((g) =>
      h('a', { class: 'shelf__card', href: `#/jogo/${g.id}` },
        h('span', { class: 'shelf__media' }, artEl(g), img(g.header_image || g.cover_image, { fallbacks: [g.cover_image], w: 420 }),
          h('span', { class: 'shelf__badge' }, h('i'), STATUS_LABEL.playing)),
        h('span', { class: 'shelf__name' }, g.name),
        h('span', { class: 'shelf__meta' }, [g.genres[0], g.hours_played ? fmtHours(g.hours_played) : null].filter(Boolean).join(' · ') || ' '),
      ),
    ),
  );
  section.hidden = false;
  setupScrolling(section, row);
}

// Rolagem horizontal no computador: setas, arrastar com o mouse e (já nativo) Shift + roda / touchpad.
let wired = false;
function setupScrolling(section, row) {
  const nav = section.querySelector('#shelfNav');
  const prev = section.querySelector('#shelfPrev');
  const next = section.querySelector('#shelfNext');
  prev.replaceChildren(icon('chev-l', 18));
  next.replaceChildren(icon('chev-r', 18));

  const update = () => {
    const max = row.scrollWidth - row.clientWidth;
    if (loop.on) { // em loop não há começo nem fim: setas sempre ativas e bordas esmaecidas dos dois lados
      nav.hidden = false;
      prev.disabled = next.disabled = false;
      section.classList.add('can-prev', 'can-next');
      return;
    }
    nav.hidden = max <= 4; // sem excesso, sem setas
    prev.disabled = row.scrollLeft <= 4;
    next.disabled = row.scrollLeft >= max - 4;
    section.classList.toggle('can-prev', !prev.disabled && !nav.hidden);
    section.classList.toggle('can-next', !next.disabled && !nav.hidden);
  };
  const loop = setupLoop(section, row, () => update());
  update();
  if (wired) return; // as ligações abaixo são feitas uma única vez
  wired = true;

  const step = (dir) => {
    const card = row.querySelector('.shelf__card');
    const gap = parseFloat(getComputedStyle(row).columnGap) || 18;
    const by = Math.max(card ? card.offsetWidth + gap : 300, row.clientWidth * 0.7);
    const reduce = prefersReducedMotion();
    loop.beforeStep(dir, by);
    row.scrollBy({ left: dir * by, behavior: reduce ? 'auto' : 'smooth' });
  };
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  row.addEventListener('scroll', update, { passive: true });
  new ResizeObserver(update).observe(row);

  // Arrastar com o mouse (toque já rola sozinho). Clique só vale se o mouse não arrastou.
  let startX = 0, startLeft = 0, down = false, dragged = false;
  row.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    down = true; dragged = false; startX = e.clientX; startLeft = row.scrollLeft;
  });
  row.addEventListener('pointermove', (e) => {
    if (!down) return;
    const dx = e.clientX - startX;
    if (!dragged && Math.abs(dx) > 5) {
      dragged = true;
      row.classList.add('is-dragging');
      row.setPointerCapture(e.pointerId);
    }
    if (dragged) row.scrollLeft = startLeft - dx;
  });
  const end = () => {
    if (!down) return;
    down = false;
    row.classList.remove('is-dragging');
  };
  row.addEventListener('pointerup', end);
  row.addEventListener('pointercancel', end);
  row.addEventListener('click', (e) => { if (dragged) { e.preventDefault(); e.stopPropagation(); dragged = false; } }, true);
  row.addEventListener('dragstart', (e) => e.preventDefault());
}

// ---------- Loop automático ----------
// O conteúdo é repetido (cópias só visuais) e a rolagem volta ao início sem salto quando passa de uma volta.
// Pausa com o mouse em cima, durante rolagem/toque/foco, com a aba escondida, fora da tela e pelo botão pausar.
const SPEED = 36; // pixels por segundo: calmo o bastante para ler os nomes
const RESUME_AFTER = 1400; // ms depois de mexer manualmente

// cloneNode não leva os ouvintes de eventos: sem isto a cópia ficava invisível (opacity 0) se a imagem ainda
// carregava na hora da cópia, e não tinha plano B quando a imagem falhava. Aqui a cópia acompanha a original.
function wireClone(orig, clone) {
  const o = orig.querySelector('img'), c = clone.querySelector('img');
  if (!c) return;
  c.loading = 'eager'; // cópias ficam fora da tela; "lazy" as faria carregar só quando já estão aparecendo
  const show = () => c.classList.add('is-in');
  if (c.complete && c.naturalWidth > 0) show(); else c.addEventListener('load', show, { once: true });
  let tries = 0;
  c.addEventListener('error', () => {
    // A original já resolveu o plano B (imagem otimizada → original → capa): usa o endereço que ela usa agora.
    const cur = o && o.isConnected !== false ? (o.getAttribute('src') || '') : '';
    if (cur && cur !== c.getAttribute('src') && tries++ < 3) { c.removeAttribute('srcset'); c.removeAttribute('sizes'); c.src = cur; return; }
    if (o && o.complete && o.naturalWidth > 0 && tries++ < 3) { c.src = o.currentSrc; return; }
    c.remove();
  });
  // Se a original ainda não terminou e depois trocar de endereço por causa de falha, a cópia acompanha.
  if (o) o.addEventListener('load', () => { if (!c.naturalWidth && c.src !== o.currentSrc) { c.removeAttribute('srcset'); c.removeAttribute('sizes'); c.src = o.currentSrc; } }, { once: true });
}

function setupLoop(section, row, onChange) {
  const state = { on: false, beforeStep: () => {} };
  // Limpa cópias de uma montagem anterior.
  row.querySelectorAll('[data-clone]').forEach((el) => el.remove());
  const play = section.querySelector('#shelfPlay');
  const originals = [...row.querySelectorAll('.shelf__card')];
  if (!play || row.scrollWidth - row.clientWidth <= 4) { play && (play.hidden = true); row.classList.remove('is-loop'); return state; }

  let cycle = 0; // largura de uma volta (cards + espaços)
  const build = () => {
    row.querySelectorAll('[data-clone]').forEach((el) => el.remove());
    const gap = parseFloat(getComputedStyle(row).columnGap) || 18;
    cycle = originals.reduce((w, el) => w + el.offsetWidth + gap, 0);
    const copies = Math.max(1, Math.ceil((row.clientWidth * 2) / cycle));
    for (let i = 0; i < copies; i++) {
      for (const el of originals) {
        const c = el.cloneNode(true);
        c.dataset.clone = '1'; c.tabIndex = -1; c.setAttribute('aria-hidden', 'true');
        wireClone(el, c);
        row.append(c);
      }
    }
  };
  build();
  state.on = true;
  row.classList.add('is-loop');
  play.hidden = false;
  play.replaceChildren(icon('pause', 18));

  let pos = row.scrollLeft, last = 0, lastSet = row.scrollLeft, manualAt = 0;
  let userPaused = prefersReducedMotion(); // quem pede menos movimento começa parado
  let hover = false, focus = false, touching = false, hidden = document.hidden, offscreen = false, raf = 0;

  const label = () => {
    play.replaceChildren(icon(userPaused ? 'play' : 'pause', 18));
    play.setAttribute('aria-label', userPaused ? 'Retomar o carrossel' : 'Pausar o carrossel');
    play.setAttribute('aria-pressed', String(userPaused));
    play.title = userPaused ? 'Retomar' : 'Pausar';
  };
  label();

  const active = () => !userPaused && !hover && !focus && !touching && !hidden && !offscreen;
  const tick = (t) => {
    raf = 0;
    if (!active()) { last = 0; return; }
    const dt = last ? Math.min(t - last, 64) : 0;
    last = t;
    if (performance.now() - manualAt > RESUME_AFTER) {
      pos += (SPEED * dt) / 1000;
      if (pos >= cycle) pos -= cycle;
      lastSet = pos;
      row.scrollTo({ left: pos, behavior: 'instant' });
    }
    raf = requestAnimationFrame(tick);
  };
  const sync = () => { if (active() && !raf) { last = 0; raf = requestAnimationFrame(tick); } };

  // Qualquer rolagem que não veio daqui (dedo, roda, arrastar, setas) vale como mexida manual.
  row.addEventListener('scroll', () => {
    if (Math.abs(row.scrollLeft - lastSet) > 2) { manualAt = performance.now(); pos = row.scrollLeft; lastSet = pos; }
    if (row.scrollLeft >= cycle + 1 && !raf) { row.scrollTo({ left: row.scrollLeft - cycle, behavior: 'instant' }); pos = lastSet = row.scrollLeft; }
  }, { passive: true });
  // Antes de uma seta voltar, salta uma volta para trás (as cópias são idênticas, então não se nota).
  state.beforeStep = (dir, by) => {
    if (dir < 0 && row.scrollLeft < by) { row.scrollTo({ left: row.scrollLeft + cycle, behavior: 'instant' }); pos = lastSet = row.scrollLeft; }
    manualAt = performance.now();
  };

  // Pausa com o mouse só em aparelhos com mouse de verdade (no celular o toque cuida disso).
  const mouseDevice = matchMedia('(hover: hover) and (pointer: fine)');
  section.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && mouseDevice.matches) hover = true; });
  section.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { hover = false; sync(); } });
  row.addEventListener('touchstart', () => { touching = true; }, { passive: true });
  const endTouch = () => { touching = false; manualAt = performance.now(); sync(); };
  row.addEventListener('touchend', endTouch, { passive: true });
  row.addEventListener('touchcancel', endTouch, { passive: true });
  section.addEventListener('focusin', (e) => { if (e.target !== play && e.target.matches(':focus-visible')) focus = true; });
  section.addEventListener('focusout', () => { focus = false; sync(); });
  document.addEventListener('visibilitychange', () => { hidden = document.hidden; sync(); });
  new IntersectionObserver(([e]) => { offscreen = !e.isIntersecting; sync(); }).observe(section);
  new ResizeObserver(() => { const w = row.clientWidth; if (w && Math.abs(w - (build.w || 0)) > 40) { build.w = w; const was = row.scrollLeft % cycle; build(); row.scrollTo({ left: was, behavior: 'instant' }); pos = lastSet = was; onChange(); } }).observe(row);
  build.w = row.clientWidth;

  play.addEventListener('click', () => { userPaused = !userPaused; label(); sync(); });
  sync();
  return state;
}
