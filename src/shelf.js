// "Jogando agora": linha com os jogos em andamento. Some se não houver nenhum.

import { h, icon, img, artEl, fmtHours, STATUS_LABEL } from './util.js';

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
        h('span', { class: 'shelf__media' }, artEl(g), img(g.header_image || g.cover_image, { fallbacks: [g.cover_image] }),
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
    nav.hidden = max <= 4; // sem excesso, sem setas
    prev.disabled = row.scrollLeft <= 4;
    next.disabled = row.scrollLeft >= max - 4;
    section.classList.toggle('can-prev', !prev.disabled && !nav.hidden);
    section.classList.toggle('can-next', !next.disabled && !nav.hidden);
  };
  update();
  if (wired) return; // as ligações abaixo são feitas uma única vez
  wired = true;

  const step = (dir) => {
    const card = row.querySelector('.shelf__card');
    const gap = parseFloat(getComputedStyle(row).columnGap) || 18;
    const by = Math.max(card ? card.offsetWidth + gap : 300, row.clientWidth * 0.7);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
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
