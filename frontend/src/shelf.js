// "Jogando agora": linha com os jogos em andamento. Some se não houver nenhum.

import { h, img, artEl, fmtHours, STATUS_LABEL } from './util.js';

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
}
