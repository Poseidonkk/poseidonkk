// Faixa de resumo e painéis de estatísticas. Tudo calculado no navegador a partir dos jogos.

import { h, fmtRating, fmtHours, STATUS_LABEL } from './util.js';

export function renderStrip(root, games) {
  const rated = games.filter((g) => g.rating != null);
  const avg = rated.length ? rated.reduce((s, g) => s + g.rating, 0) / rated.length : null;
  const items = [
    [games.length, 0, 'Jogos cadastrados'],
    [games.filter((g) => g.status === 'completed').length, 0, 'Jogos finalizados'],
    [avg, 1, 'Nota média'],
    [games.filter((g) => g.completed_100).length, 0, '100% concluídos'],
  ];
  root.replaceChildren(
    ...items.map(([v, dec, l]) =>
      h('div', { class: 'strip__item' },
        // data-count: o número sobe de 0 até o valor quando a faixa aparece na tela (ver scroll.js).
        h('span', { class: 'strip__value', dataset: v == null ? {} : { count: String(v), dec: String(dec) } }, v == null ? '—' : dec ? fmtRating(v) : String(v)),
        h('span', { class: 'strip__label' }, l)),
    ),
  );
}

const bars = (rows, max) =>
  h(
    'ul',
    { class: 'bars' },
    rows.map(([label, n], i) =>
      h('li', { class: 'bar', style: `--bi:${i}` }, h('span', null, label), h('span', { class: 'bar__value' }, n),
        h('span', { class: 'bar__track' }, h('span', { class: 'bar__fill', style: `--v:${max ? n / max : 0}` }))),
    ),
  );

const panel = (title, ...children) => h('article', { class: 'panel' }, h('h3', null, title), ...children);

export function renderInsights(section, root, games) {
  if (!games.length) {
    section.hidden = true;
    return;
  }
  const panels = [];

  const byStatus = Object.keys(STATUS_LABEL).map((k) => [STATUS_LABEL[k], games.filter((g) => g.status === k).length]);
  panels.push(panel('Por status', bars(byStatus, Math.max(...byStatus.map((r) => r[1])))));

  const counts = new Map();
  for (const g of games) for (const name of g.genres) counts.set(name, (counts.get(name) || 0) + 1);
  const topGenres = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR')).slice(0, 6);
  if (topGenres.length) panels.push(panel('Gêneros mais jogados', bars(topGenres, topGenres[0][1])));

  const top = games.filter((g) => g.rating != null).sort((a, b) => b.rating - a.rating || b.id - a.id).slice(0, 5);
  if (top.length) {
    panels.push(
      panel('Cinco mais bem avaliados',
        h('ol', { class: 'rank' }, top.map((g) => h('li', null, h('a', { href: `#/jogo/${g.id}` }, h('span', null, g.name), h('b', null, fmtRating(g.rating))))))),
    );
  }

  const hours = games.reduce((s, g) => s + (g.hours_played || 0), 0);
  const years = new Map();
  for (const g of games) if (g.finished_at) years.set(g.finished_at.slice(0, 4), (years.get(g.finished_at.slice(0, 4)) || 0) + 1);
  const yearRows = [...years].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 5);
  if (hours > 0 || yearRows.length) {
    panels.push(
      panel('Tempo e conclusões',
        hours > 0 && h('p', { class: 'big' }, fmtHours(hours).replace(' h', ''), h('small', null, ' horas jogadas')),
        yearRows.length > 0 && bars(yearRows.map(([y, n]) => [`Concluídos em ${y}`, n]), Math.max(...yearRows.map((r) => r[1])))),
    );
  }

  root.replaceChildren(...panels);
  section.hidden = false;
}
