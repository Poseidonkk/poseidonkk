// Faixa de resumo e painéis de estatísticas. Tudo calculado no navegador a partir dos jogos.

import { h, fmtRating, fmtAvg, fmtHours, STATUS_LABEL } from './util.js';
import { featureOn } from './store.js';
import { BANDS, BAND_ORDER, bandOf, decadeOf } from './filters.js';

export function renderStrip(root, games) {
  const rated = games.filter((g) => g.rating != null);
  const avg = rated.length ? rated.reduce((s, g) => s + g.rating, 0) / rated.length : null;
  const items = [
    [games.length, 0, 'Jogos cadastrados'],
    [games.filter((g) => g.status === 'completed').length, 0, 'Jogos finalizados'],
    [avg, 1, 'Nota média'],
    [games.filter((g) => g.completed_100).length, 0, '100% concluídos'],
  ];
  // Itens sem dado (nota média sem nenhuma nota, 0 finalizados, 0 jogos 100%) não aparecem.
  const shown = items.filter(([v], i) => i === 0 || (v != null && v > 0));
  root.hidden = !games.length || !featureOn('statsStrip');
  root.replaceChildren(
    h('div', { class: 'strip__panel', style: `--n:${shown.length};--rows:${Math.ceil(shown.length / 2) * 2}` },
      ...shown.map(([v, dec, l], i) =>
        h('div', { class: 'strip__item', style: `--si:${i}` },
          // data-count: o número sobe de 0 até o valor quando a faixa aparece na tela (ver scroll.js).
          h('span', { class: 'strip__value', dataset: v == null ? {} : { count: String(v), dec: String(dec) } }, v == null ? '—' : dec ? fmtAvg(v) : String(v)),
          h('span', { class: 'strip__label' }, l)),
      )),
  );
}

// Cada linha é um botão: ao clicar, a biblioteca abre já filtrada por aquele item.
// rows: [rótulo, quantidade, filtro | null]. Sem filtro (ou sem jogos), a linha fica só informativa.
const bars = (rows, max, onPick) =>
  h(
    'ul',
    { class: 'bars' },
    rows.map(([label, n, patch], i) => {
      const body = [
        h('span', { class: 'bar__label' }, label), h('span', { class: 'bar__value' }, n),
        h('span', { class: 'bar__track' }, h('span', { class: 'bar__fill', style: `--v:${max ? n / max : 0}` })),
      ];
      return h('li', { style: `--bi:${i}` },
        patch && n > 0 && onPick
          ? h('button', {
              type: 'button', class: 'bar bar--link', 'aria-label': `Ver ${n} ${n === 1 ? 'jogo' : 'jogos'}: ${label}`,
              onclick: () => onPick(patch),
            }, body)
          : h('div', { class: 'bar' }, body));
    }),
  );

const panel = (title, ...children) => h('article', { class: 'panel' }, h('h3', null, title), ...children);

export function renderInsights(section, root, games, onPick) {
  if (!games.length || !featureOn('stats')) {
    section.hidden = true;
    return;
  }
  const panels = [];

  const byStatus = Object.keys(STATUS_LABEL).filter((k) => k !== 'wishlist').map((k) => [STATUS_LABEL[k], games.filter((g) => g.status === k).length, { cat: k }]);
  if (featureOn('statsStatus')) panels.push(panel('Por status', bars(byStatus, Math.max(...byStatus.map((r) => r[1])), onPick)));

  const counts = new Map();
  for (const g of games) for (const name of g.genres) counts.set(name, (counts.get(name) || 0) + 1);
  const topGenres = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR')).slice(0, 6);
  if (topGenres.length && featureOn('statsGenres')) panels.push(panel('Gêneros mais jogados', bars(topGenres.map(([name, n]) => [name, n, { genre: name }]), topGenres[0][1], onPick)));

  const top = games.filter((g) => g.rating != null).sort((a, b) => b.rating - a.rating || b.id - a.id).slice(0, 5);
  if (top.length && featureOn('statsTop')) {
    panels.push(
      panel('Cinco mais bem avaliados',
        h('ol', { class: 'rank' }, top.map((g) => h('li', null, h('a', { href: `#/jogo/${g.id}` }, h('span', null, g.name), h('b', null, fmtRating(g.rating))))))),
    );
  }

  const bandRows = BAND_ORDER.map((k) => [BANDS[k].label.replace('Notas de ', '').replace('Notas ', ''), games.filter((g) => bandOf(g.rating) === k).length, { band: k }]);
  if (bandRows.some((r) => r[1] > 0) && featureOn('statsBands')) {
    panels.push(panel('Distribuição das notas', bars(bandRows, Math.max(...bandRows.map((r) => r[1])), onPick)));
  }

  const mostHours = games.filter((g) => g.hours_played > 0).sort((a, b) => b.hours_played - a.hours_played || b.id - a.id).slice(0, 5);
  if (mostHours.length && featureOn('statsHours')) {
    panels.push(
      panel('Mais horas jogadas',
        h('ol', { class: 'rank' }, mostHours.map((g) => h('li', null, h('a', { href: `#/jogo/${g.id}` }, h('span', null, g.name), h('b', null, fmtHours(g.hours_played))))))),
    );
  }

  const decades = new Map();
  for (const g of games) { const d = decadeOf(g); if (d != null) decades.set(d, (decades.get(d) || 0) + 1); }
  const decadeRows = [...decades].sort((a, b) => b[0] - a[0]).slice(0, 6);
  if (decadeRows.length && featureOn('statsDecades')) {
    panels.push(panel('Por década de lançamento', bars(decadeRows.map(([d, n]) => [`Anos ${d}`, n, { decade: String(d) }]), Math.max(...decadeRows.map((r) => r[1])), onPick)));
  }

  const hours = games.reduce((s, g) => s + (g.hours_played || 0), 0);
  const years = new Map();
  for (const g of games) if (g.finished_at) years.set(g.finished_at.slice(0, 4), (years.get(g.finished_at.slice(0, 4)) || 0) + 1);
  const yearRows = [...years].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 5);
  if ((hours > 0 || yearRows.length) && featureOn('statsYears')) {
    panels.push(
      panel('Tempo e conclusões',
        hours > 0 && h('p', { class: 'big' }, fmtHours(hours).replace(' h', ''), h('small', null, ' horas jogadas')),
        yearRows.length > 0 && bars(yearRows.map(([y, n]) => [`Concluídos em ${y}`, n, { year: y }]), Math.max(...yearRows.map((r) => r[1])), onPick)),
    );
  }

  if (featureOn('statsTimeline')) {
    const tl = timeline(games, onPick);
    if (tl) panels.push(tl);
  }

  root.replaceChildren(...panels);
  section.hidden = panels.length === 0;
}

// Linha do tempo: colunas com quantos jogos foram zerados em cada ano. Só existe se algum jogo tem data de conclusão.
function timeline(games, onPick) {
  const years = new Map();
  for (const g of games) if (g.finished_at) years.set(g.finished_at.slice(0, 4), (years.get(g.finished_at.slice(0, 4)) || 0) + 1);
  if (!years.size) return null;
  const rows = [...years].sort((a, b) => a[0].localeCompare(b[0])).slice(-8);
  const max = Math.max(...rows.map((r) => r[1]));
  return h('article', { class: 'panel panel--wide' },
    h('h3', null, 'Zerados por ano'),
    h('ol', { class: 'tl', style: `--cols:${rows.length}` },
      rows.map(([y, n], i) =>
        h('li', { style: `--bi:${i}` },
          h('button', { type: 'button', class: 'tl__col', 'aria-label': `${n} ${n === 1 ? 'jogo concluído' : 'jogos concluídos'} em ${y}`, onclick: () => onPick({ year: y }) },
            h('b', { class: 'tl__n' }, n),
            h('span', { class: 'tl__bar' }, h('i', { style: `--v:${n / max}` })),
            h('span', { class: 'tl__y' }, y))))));
}
