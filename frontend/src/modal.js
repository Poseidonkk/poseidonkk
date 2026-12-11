// Modal de detalhes. Usa <dialog> (foco preso, Esc e fundo inerte já vêm do navegador).
// A URL guarda o jogo aberto (#/jogo/ID), então o link pode ser compartilhado e o botão
// "voltar" do navegador fecha o modal.

import { API_URL } from './api.js';
import { state, featureOn } from './store.js';
import {
  h, icon, img, resized, artEl, heroSrc, fmtRating, fmtHours, fmtDate, STATUS_LABEL, prefersReducedMotion,
} from './util.js';

let dlg;
let lastOrigin = null;
let openedByClick = false;
let closeTimer = 0;
let dismissed = false; // o arrasto para baixo já tirou o modal da tela: fecha sem repetir a animação
let currentId = null;
const BASE_TITLE = document.title;
const descMeta = document.querySelector('meta[name="description"]');
const BASE_DESC = descMeta?.content || '';

const ROUTE = /^#\/jogo\/(\d+)$/;

// Lista usada para ir ao jogo anterior/seguinte (vem de main.js: os jogos visíveis com os filtros atuais).
let listFn = () => [];
export function setModalList(fn) { listFn = fn; }
const siblings = () => {
  let list = listFn();
  let i = list.findIndex((x) => x.id === currentId);
  if (i < 0) { list = state.wishlist.some((x) => x.id === currentId) ? state.wishlist : state.games; i = list.findIndex((x) => x.id === currentId); } // aberto fora do filtro atual
  return i < 0 ? { list: [], i: -1 } : { list, i };
};

// Link do jogo: o endereço do próprio site com #/jogo/ID, que abre direto a janela do jogo.
function shareUrl(id) {
  return `${location.origin}${location.pathname.replace(/index\.html$/, '')}#/jogo/${id}`;
}
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = h('textarea', { readonly: '', style: 'position:fixed;opacity:0;top:0;left:0' });
    ta.value = text;
    dlg.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* sem suporte */ }
    ta.remove();
    return ok;
  }
}
// Dois jeitos de compartilhar: o link do próprio site e, quando há API, o link com prévia (capa e nota no Discord/WhatsApp).
function copyButton(g) {
  const flash = (btn, restore, ok, okText, badText) => {
    clearTimeout(btn._t);
    btn.classList.toggle('is-done', ok);
    btn.replaceChildren(icon(ok ? 'check' : 'link', 15), h('span', null, ok ? okText : badText));
    btn._t = setTimeout(() => { btn.classList.remove('is-done'); btn.replaceChildren(...restore); }, 1900);
  };
  const label = [icon('link', 15), h('span', null, 'Copiar link')];
  const btn = h('button', { type: 'button', class: 'btn btn--soft' }, ...label);
  btn.addEventListener('click', async () => flash(btn, label, await copyText(shareUrl(g.id)), 'Link copiado', 'Não consegui copiar'));
  if (!API_URL) return btn;
  const altLabel = [h('span', null, 'Copiar link com prévia')];
  const alt = h('button', { type: 'button', class: 'copy__alt', title: 'Ao colar no Discord, WhatsApp ou Telegram, aparece a capa e a minha nota' }, ...altLabel);
  alt.addEventListener('click', async () => flash(alt, altLabel, await copyText(`${API_URL}/api/share/${g.id}`), 'Link copiado', 'Não consegui copiar'));
  return h('div', { class: 'copy' }, btn, alt);
}

function navButton(dir) {
  return h('button', {
    type: 'button', class: `modal__nav modal__nav--${dir < 0 ? 'prev' : 'next'}`,
    'aria-label': dir < 0 ? 'Jogo anterior' : 'Próximo jogo', title: dir < 0 ? 'Anterior (←)' : 'Próximo (→)',
    onclick: () => go(dir),
  }, icon(dir < 0 ? 'chev-l' : 'chev-r', 20));
}

// Requisitos de sistema (PC): duas colunas, mínimos e recomendados. Some se o recurso estiver desligado no admin
// ou se a Steam não publicou requisitos para o jogo.
// Capturas de tela da Steam: imagem grande + faixa de miniaturas. Só aparece se o jogo tiver capturas e o recurso estiver ligado.
const SHOT_W = matchMedia('(max-width: 720px), (pointer: coarse)').matches ? 960 : 1280;
const shotThumb = (u) => u.replace('.1920x1080.', '.600x338.');
function shotsBlock(g) {
  const list = Array.isArray(g.screenshots) ? g.screenshots : [];
  if (!featureOn('screenshots') || !list.length) return null;
  let cur = 0, shotToken = 0;
  const big = h('img', { class: 'shots__img', alt: '', draggable: 'false', decoding: 'async', referrerpolicy: 'no-referrer' });
  const count = h('span', { class: 'shots__n', 'aria-live': 'polite' });
  const thumbs = list.map((u, i) =>
    h('button', { type: 'button', class: 'shots__thumb', draggable: 'false', 'aria-label': `Ver captura ${i + 1} de ${list.length}`, onclick: () => pick(i) },
      img(shotThumb(u), { fallbacks: [u], w: 240, eager: i < 8 }))); // eager: a faixa fica no fim da janela e, em "lazy", só começava a baixar quando se rolava até ela
  const strip = list.length > 1 ? h('div', { class: 'shots__strip' }, thumbs) : null;
  // Capturas já pedidas (guardadas para o navegador não descartar): a troca de uma captura para a próxima é instantânea.
  const ahead = new Map();
  let dir = 1;
  function warmShots() {
    for (const k of [dir, -dir, 2 * dir]) { // a próxima, a anterior (o arrasto pode ir para qualquer lado) e a seguinte
      const idx = (cur + k + list.length * 3) % list.length;
      if (idx === cur || ahead.has(idx)) continue;
      const im = new Image();
      im.referrerPolicy = 'no-referrer';
      im.src = resized(list[idx], SHOT_W);
      im.decode?.().catch(() => {});
      ahead.set(idx, im);
    }
  }
  function pick(i) {
    const n = (i + list.length) % list.length;
    if (n !== cur) dir = ((n - cur + list.length) % list.length) <= list.length / 2 ? 1 : -1; // sentido da navegação: pré-carrega "para frente" nele
    cur = n;
    // Mostra já a miniatura (pequena, chega rápido) e troca pela captura grande quando ela terminar de carregar: o quadro nunca fica vazio.
    const mine = ++shotToken;
    const full = resized(list[cur], SHOT_W);
    big.classList.remove('is-in');
    big.onerror = null;
    big.onload = () => { big.classList.add('is-in'); };
    const tn = shotThumb(list[cur]);
    if (tn !== list[cur]) big.src = tn; // sem miniatura própria, espera a captura grande
    const hi = new Image();
    hi.referrerPolicy = 'no-referrer';
    hi.onload = () => { if (mine !== shotToken) return; big.src = full; warmShots(); };
    hi.onerror = () => { if (mine === shotToken) big.src = list[cur]; };
    hi.src = full;
    big.alt = `Captura de tela ${cur + 1} de ${list.length} de ${g.name}`;
    count.textContent = `${cur + 1} / ${list.length}`;
    thumbs.forEach((t, k) => { t.setAttribute('aria-current', String(k === cur)); });
    const t = thumbs[cur];
    if (strip && strip.clientWidth) strip.scrollTo({ left: t.offsetLeft - (strip.clientWidth - t.clientWidth) / 2, behavior: prefersReducedMotion() ? 'auto' : 'smooth' }); // rola só a faixa, não a página
  }
  const fig = h('figure', { class: 'shots__stage' }, big,
    list.length > 1 && h('button', { type: 'button', class: 'shots__nav shots__nav--prev', 'aria-label': 'Captura anterior', onclick: () => pick(cur - 1) }, icon('chev-l', 18)),
    list.length > 1 && h('button', { type: 'button', class: 'shots__nav shots__nav--next', 'aria-label': 'Próxima captura', onclick: () => pick(cur + 1) }, icon('chev-r', 18)),
    count,
    document.fullscreenEnabled && h('button', { type: 'button', class: 'shots__full', 'aria-label': 'Ver em tela cheia', onclick: () => (document.fullscreenElement ? document.exitFullscreen() : fig.requestFullscreen?.()) }, icon('expand', 16)));
  const box = h('section', { class: 'shots', ondragstart: (e) => e.preventDefault(), 'data-no-swipe': '', 'aria-label': 'Capturas de tela' }, h('h3', null, 'Capturas de tela'), fig,
    strip);
  // Setas só trocam a captura aqui dentro (não passam para a navegação entre jogos).
  box.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.stopPropagation();
    pick(cur + (e.key === 'ArrowRight' ? 1 : -1));
  });
  pick(0);
  if (list.length > 1) { swipeStage(fig, big, (step) => pick(cur + step)); if (strip) dragStrip(strip); }
  return box;
}

// Arrastar a captura grande de lado a lado (mouse, dedo ou caneta): a imagem acompanha o dedo e, se o gesto for longo ou rápido o bastante, troca.
// Vertical continua rolando a janela (touch-action: pan-y). Só `transform` é animado, no máximo uma vez por quadro.
function swipeStage(fig, big, step) {
  let id = null, sx = 0, sy = 0, dx = 0, t0 = 0, mode = null, raf = 0;
  const paint = () => { raf = 0; big.style.transform = `translate3d(${dx}px, 0, 0)`; };
  const reset = () => { cancelAnimationFrame(raf); raf = 0; id = null; mode = null; };
  fig.addEventListener('pointerdown', (e) => {
    if (id != null || (e.pointerType === 'mouse' && e.button !== 0) || e.target.closest('button')) return;
    id = e.pointerId; sx = e.clientX; sy = e.clientY; dx = 0; mode = null; t0 = performance.now();
  });
  fig.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const mx = e.clientX - sx, my = e.clientY - sy;
    if (!mode) {
      if (Math.abs(mx) < 6 && Math.abs(my) < 6) return;
      if (Math.abs(my) > Math.abs(mx)) return reset(); // gesto vertical: deixa a janela rolar
      mode = 'x';
      try { fig.setPointerCapture(id); } catch {}
      big.style.transition = 'none';
      fig.classList.add('is-drag');
    }
    dx = mx;
    if (!raf) raf = requestAnimationFrame(paint);
  });
  const end = (e, cancelled) => {
    if (e.pointerId !== id) return;
    const was = mode === 'x';
    const v = dx / Math.max(1, performance.now() - t0); // px/ms
    const far = Math.abs(dx) > fig.clientWidth * 0.18 || (Math.abs(v) > 0.4 && Math.abs(dx) > 24);
    const from = dx;
    reset();
    if (!was) return;
    fig.classList.remove('is-drag');
    cancelAnimationFrame(raf);
    if (far && !cancelled) {
      big.style.transition = ''; big.style.transform = '';
      step(from < 0 ? 1 : -1);
      if (!prefersReducedMotion()) big.animate([{ transform: `translate3d(${from < 0 ? 56 : -56}px, 0, 0)` }, { transform: 'translate3d(0, 0, 0)' }], { duration: 260, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    } else {
      big.style.transition = 'transform 240ms cubic-bezier(0.23, 1, 0.32, 1)'; // volta ao lugar
      big.style.transform = '';
      setTimeout(() => { big.style.transition = ''; }, 260);
    }
  };
  fig.addEventListener('pointerup', (e) => end(e, false));
  fig.addEventListener('pointercancel', (e) => end(e, true));
}

// Faixa de miniaturas: o dedo já rola sozinho; com o mouse, clicar e arrastar também rola (e o arrasto não conta como clique).
function dragStrip(strip) {
  let down = false, moved = false, sx = 0, sl = 0, suppress = false;
  strip.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    down = true; moved = false; suppress = false; sx = e.clientX; sl = strip.scrollLeft;
  });
  strip.addEventListener('pointermove', (e) => {
    if (!down) return;
    const d = e.clientX - sx;
    if (!moved && Math.abs(d) > 5) { moved = true; strip.classList.add('is-drag'); try { strip.setPointerCapture(e.pointerId); } catch {} }
    if (moved) strip.scrollLeft = sl - d;
  });
  const up = () => { if (!down) return; down = false; suppress = moved; if (moved) strip.classList.remove('is-drag'); moved = false; };
  strip.addEventListener('pointerup', up);
  strip.addEventListener('pointercancel', up);
  // Roda do mouse: o giro vertical rola a faixa de lado. Quando ela já chegou ao fim naquele sentido, a roda volta a rolar a janela.
  let wheelT = 0;
  strip.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaX) >= Math.abs(e.deltaY) || e.ctrlKey) return; // gesto horizontal (touchpad) já rola sozinho; ctrl = zoom
    const max = strip.scrollWidth - strip.clientWidth;
    if (max <= 0 || (e.deltaY < 0 && strip.scrollLeft <= 0) || (e.deltaY > 0 && strip.scrollLeft >= max - 1)) return;
    e.preventDefault();
    const px = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaMode === 2 ? e.deltaY * strip.clientWidth : e.deltaY;
    strip.classList.add('is-wheel'); // sem "ímã" enquanto a roda gira
    strip.scrollLeft += px;
    clearTimeout(wheelT);
    wheelT = setTimeout(() => strip.classList.remove('is-wheel'), 140);
  }, { passive: false });
  strip.addEventListener('click', (e) => { if (suppress) { suppress = false; e.preventDefault(); e.stopPropagation(); } }, true);
}

// Resenha longa (opcional): parágrafos separados por linha em branco.
function reviewBlock(g) {
  const text = (g.review || '').trim();
  if (!text || !featureOn('review')) return null;
  return h('div', { class: 'modal__review' }, h('h3', null, 'Minha resenha'), text.split(/\n{2,}/).map((p) => h('p', null, p.trim())).filter((p) => p.textContent));
}

function requirementsBlock(g) {
  const r = g.requirements;
  if (state.features?.requirements === false || !r) return null;
  const sides = [['Mínimos', r.min], ['Recomendados', r.rec]].filter(([, items]) => Array.isArray(items) && items.length);
  if (!sides.length) return null;
  return h(
    'section',
    { class: 'modal__reqs', 'aria-label': 'Requisitos de sistema' },
    h('h3', null, 'Requisitos de sistema'),
    h(
      'div',
      { class: `reqs reqs--${sides.length}` },
      sides.map(([title, items]) =>
        h(
          'div',
          { class: 'reqs__col' },
          h('h4', null, title),
          h('dl', null, items.map((it) => [it.l && h('dt', null, it.l), h('dd', null, it.v)])),
        ),
      ),
    ),
  );
}

function buildContent(g) {
  const { list, i } = siblings();
  const many = list.length > 1;
  const banner = h(
    'div',
    { class: 'modal__banner' },
    artEl(g),
    img(heroSrc(g), heroOpts(g)),
    h('span', { class: 'modal__grab', 'aria-hidden': 'true' }),
    many && navButton(-1),
    many && navButton(1),
    many && h('span', { class: 'modal__count', 'aria-label': `Jogo ${i + 1} de ${list.length}` }, `${i + 1} / ${list.length}`),
    h('button', { type: 'button', class: 'modal__close', 'aria-label': 'Fechar', onclick: requestClose }, icon('close', 18)),
  );

  const cover = h('div', { class: 'modal__cover' }, artEl(g), img(g.cover_image || g.header_image, coverOpts(g)));

  const statusLine = [STATUS_LABEL[g.status], g.completed_100 && '100%', g.is_favorite && 'Favorito'].filter(Boolean).join(' · ');
  const byline = [g.developer, g.publisher && g.publisher !== g.developer ? g.publisher : null, g.release_date && fmtDate(g.release_date)]
    .filter(Boolean).join(' · ');

  // Cada item só aparece se tiver valor; se nenhum tiver, a faixa inteira some.
  const tiles = [
    g.hours_played != null && ['Horas jogadas', fmtHours(g.hours_played)],
    g.started_at && ['Início', fmtDate(g.started_at)],
    g.finished_at && ['Conclusão', fmtDate(g.finished_at)],
  ].filter(Boolean);

  return [
    banner,
    h(
      'div',
      { class: 'modal__main' },
      h(
        'div',
        { class: 'modal__side' },
        cover,
        g.steam_url && h('a', { class: 'btn btn--primary', href: g.steam_url, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir na Steam', icon('out', 14)),
        copyButton(g),
      ),
      h(
        'div',
        { class: 'modal__content' },
        h(
          'div',
          { class: 'modal__head' },
          h(
            'div',
            null,
            h('span', { class: 'modal__status' }, statusLine),
            h('h2', { class: 'modal__title', id: 'modalTitle' }, g.name),
            byline && h('p', { class: 'modal__sub' }, byline),
          ),
          g.status !== 'wishlist' && h('div', { class: 'modal__score' }, h('b', null, g.rating != null ? fmtRating(g.rating) : '-'), h('span', null, g.rating != null ? 'minha nota' : 'sem nota')),
        ),
        (g.genres.length > 0 || (featureOn('tags') && g.tags?.length > 0)) && h('div', { class: 'modal__tags' },
          g.genres.map((name) => h('span', { class: 'pill' }, name)),
          featureOn('tags') && (g.tags || []).map((t) => h('button', { type: 'button', class: 'pill pill--tag', title: `Ver jogos com a etiqueta "${t}"`, onclick: () => { requestClose(); window.dispatchEvent(new CustomEvent('pk-filter', { detail: { tag: t } })); } }, `# ${t}`))),
        g.comment && h('div', { class: 'modal__comment' }, h('h3', null, 'Meu comentário'), h('p', null, g.comment)),
        reviewBlock(g),
        g.description && h('div', { class: 'modal__about' }, h('h3', null, 'Sinopse da Steam'), h('p', { class: 'modal__desc' }, g.description)),
        shotsBlock(g),
        requirementsBlock(g),
        tiles.length > 0 && h('div', { class: 'modal__stats' }, tiles.map(([label, value]) => h('div', { class: 'tile' }, h('span', null, label), h('b', null, value)))),
      ),
    ),
  ];
}

// ---------- Página parada atrás da janela ----------
// Com o modal aberto (e ao fechar) a página de trás não pode se mover: o navegador pode rolar sozinho ao restaurar o histórico,
// devolver o foco ao botão/card de origem ou trocar a rolagem do documento. Guardamos a posição e a devolvemos se algo mexer nela.
let pinY = null;
const onPinScroll = () => { if (pinY != null && Math.abs(window.scrollY - pinY) > 1) window.scrollTo({ top: pinY, behavior: 'instant' }); };
function pinPage() {
  if (pinY != null) return;
  pinY = window.scrollY;
  try { history.scrollRestoration = 'manual'; } catch { /* sem suporte */ }
  window.addEventListener('scroll', onPinScroll, { passive: true });
}
function unpinPage() {
  if (pinY == null) return;
  const y = pinY;
  pinY = null;
  window.removeEventListener('scroll', onPinScroll);
  try { history.scrollRestoration = 'auto'; } catch { /* sem suporte */ }
  // Depois de fechar, o foco volta ao card e o histórico recua: confere por alguns quadros que a página ficou onde estava.
  let n = 0;
  const fix = () => {
    if (Math.abs(window.scrollY - y) > 1) window.scrollTo({ top: y, behavior: 'instant' });
    if (++n < 10 && !dlg.open) requestAnimationFrame(fix);
  };
  requestAnimationFrame(fix);
}

function show(id, dir = 0) {
  const g = state.games.find((x) => x.id === id) || state.wishlist.find((x) => x.id === id);
  if (!g) {
    history.replaceState(null, '', location.pathname + location.search);
    return hide(true);
  }
  clearTimeout(closeTimer);
  dismissed = false;
  resetDrag();
  dlg.classList.remove('is-closing');
  currentId = id; // antes de montar: os botões anterior/seguinte dependem do jogo atual
  dlg.replaceChildren(...buildContent(g));
  dlg.setAttribute('aria-labelledby', 'modalTitle');
  dlg.scrollTop = 0;
  document.title = `${g.name}${g.rating != null && g.status !== 'wishlist' ? ` · nota ${fmtRating(g.rating)}` : ''} · Poseidonkk`;
  if (descMeta) descMeta.content = [g.status !== 'wishlist' && g.rating != null && `Minha nota: ${fmtRating(g.rating)}/10`, STATUS_LABEL[g.status], g.genres.slice(0, 2).join(', '), (g.comment || g.description || '').replace(/\s+/g, ' ').slice(0, 120)].filter(Boolean).join(' · ');

  if (!dlg.open) {
    pinPage();
    dlg.showModal();
    // Foco inicial no próprio modal (e não na seta "anterior", que mostrava um anel ao abrir por link ou teclado).
    dlg.tabIndex = -1; dlg.focus({ preventScroll: true });
    // O modal nasce a partir do card clicado (só no desktop).
    if (lastOrigin && window.innerWidth > 720) {
      const o = lastOrigin.getBoundingClientRect();
      const d = dlg.getBoundingClientRect();
      dlg.style.setProperty('--dx', `${o.left + o.width / 2 - (d.left + d.width / 2)}px`);
      dlg.style.setProperty('--dy', `${o.top + o.height / 2 - (d.top + d.height / 2)}px`);
    } else {
      dlg.style.removeProperty('--dx');
      dlg.style.removeProperty('--dy');
    }
    requestAnimationFrame(() => requestAnimationFrame(() => dlg.classList.add('is-open')));
  }
  lastOrigin = null;
  if (dir && !prefersReducedMotion()) slideIn(dir);
  preloadNeighbors();
}

// Entrada lateral do conteúdo ao trocar de jogo (dir 1 = veio da direita).
function slideIn(dir) {
  const from = `translate3d(${dir * 44}px, 0, 0)`;
  const opts = { duration: 240, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'backwards' };
  dlg.querySelector('.modal__main')?.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: 'none' }], opts);
  // Banner: só um leve deslocamento, dentro da área (a imagem não sai do quadro).
  dlg.querySelectorAll('.modal__banner > img, .modal__banner > .art').forEach((el) =>
    el.animate([{ opacity: 0.35, transform: `translate3d(${dir * 18}px, 0, 0) scale(1.06)` }, { opacity: 1, transform: 'none' }], opts));
}

// ---------- Pré-carregamento das imagens da janela do jogo ----------
// As imagens são pedidas com EXATAMENTE as mesmas opções que a janela usa (mesmo endereço, mesmo srcset/sizes),
// senão o navegador baixaria de novo ao abrir. Ficam guardadas para o navegador não descartar.
const heroOpts = (g) => ({ fallbacks: [g.header_image, g.cover_image], eager: true, w: 1200, sizes: '(max-width: 760px) 100vw, 760px' });
const coverOpts = (g) => ({ fallbacks: [g.header_image], eager: true, w: 360 });
const warmed = new Map(); // id → elementos <img> (fora da página)
// Celular: poucas imagens guardadas (cada uma decodificada ocupa vários MB) e sem decodificar à força.
const LITE = matchMedia('(max-width: 720px), (pointer: coarse)').matches;
const WARM_MAX = LITE ? 6 : 60;

export function warmGame(g) {
  if (!g || warmed.has(g.id)) return;
  const els = (LITE ? [img(heroSrc(g), heroOpts(g))] : [img(heroSrc(g), heroOpts(g)), img(g.cover_image || g.header_image, coverOpts(g))]).filter(Boolean);
  // Primeira captura de tela (a janela mostra ela em destaque).
  const shot = featureOn('screenshots') && Array.isArray(g.screenshots) ? g.screenshots[0] : null;
  if (shot) { const im = new Image(); im.referrerPolicy = 'no-referrer'; im.src = resized(shot, SHOT_W); els.push(im); }
  if (!LITE) els.forEach((im) => im.decode?.().catch(() => {}));
  warmed.set(g.id, els);
  if (warmed.size > WARM_MAX) warmed.delete(warmed.keys().next().value);
}

function preloadNeighbors() {
  const { list, i } = siblings();
  if (list.length < 2) return;
  for (const k of (LITE ? [1, -1] : [1, -1, 2])) warmGame(list[(i + k + list.length) % list.length]);
}

// Depois que a página terminou de carregar, vai aquecendo (aos poucos, em tempo ocioso) as imagens dos primeiros jogos da lista.
// Não faz nada com "economia de dados" ligada ou conexão lenta.
export function warmLibrary(limit = LITE ? 4 : 24) {
  const conn = navigator.connection;
  if (conn?.saveData || /(^|-)2g$|3g/.test(conn?.effectiveType || '')) return;
  const queue = [...listFn().slice(0, limit), ...(LITE ? [] : state.wishlist.slice(0, 8))];
  const idle = window.requestIdleCallback || ((fn) => setTimeout(() => fn({ timeRemaining: () => 8 }), 250));
  const step = () => {
    if (!queue.length) return;
    if (document.hidden) { setTimeout(step, 2000); return; }
    warmGame(queue.shift());
    idle(() => setTimeout(step, 150), { timeout: 3000 });
  };
  const start = () => setTimeout(() => idle(step, { timeout: 3000 }), 800);
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start, { once: true });
}

// Vai para o jogo anterior (-1) ou seguinte (1) da lista atual, dando a volta nas pontas.
// A saída continua de onde o dedo/mouse soltou (offset) e só depois entra o novo jogo: sem salto e sem tranco.
let navigating = false;
async function go(dir, offset = 0) {
  const { list, i } = siblings();
  if (navigating || list.length < 2 || dlg.classList.contains('is-closing')) return;
  navigating = true;
  try {
    const main = dlg.querySelector('.modal__main');
    if (main && !prefersReducedMotion()) {
      const out = main.animate(
        [{ transform: `translate3d(${offset}px, 0, 0)`, opacity: 1 - Math.min(Math.abs(offset) / 500, 0.4) }, { transform: `translate3d(${-dir * 56}px, 0, 0)`, opacity: 0 }],
        { duration: 150, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' },
      );
      await out.finished.catch(() => {});
    }
    const next = list[(i + dir + list.length) % list.length];
    // replaceState não cria outra entrada no histórico: "voltar" continua fechando o modal.
    history.replaceState(null, '', `${location.pathname}${location.search}#/jogo/${next.id}`);
    show(next.id, dir);
  } finally {
    navigating = false;
  }
}

function hide(immediate = false) {
  currentId = null;
  document.title = BASE_TITLE;
  if (descMeta) descMeta.content = BASE_DESC;
  if (!dlg.open) return;
  dlg.classList.remove('is-open');
  if (immediate || dismissed || prefersReducedMotion()) {
    dismissed = false;
    dlg.close();
    resetDrag();
    return;
  }
  dlg.classList.add('is-closing');
  closeTimer = setTimeout(() => {
    dlg.close();
    dlg.classList.remove('is-closing');
    resetDrag();
  }, 190);
}

function syncFromHash() {
  const m = location.hash.match(ROUTE);
  if (m) show(Number(m[1]));
  else hide();
}

function requestClose() {
  if (openedByClick) {
    openedByClick = false;
    history.back(); // dispara hashchange, que fecha o modal
  } else {
    history.replaceState(null, '', location.pathname + location.search);
    hide();
  }
}

// Abre pelo clique em um card/botão, guardando o elemento para a animação de origem.
export function openGame(id, originEl) {
  lastOrigin = originEl || null;
  openedByClick = true;
  location.hash = `#/jogo/${id}`;
}

// ---------- Arrastar para baixo para fechar (só no celular) ----------
// Só vale quando o conteúdo está no topo; arrastar para cima ou rolar o texto continua normal.
const MOBILE = '(max-width: 720px)';
const CLOSE_DISTANCE = 120; // pixels arrastados para fechar
const CLOSE_SPEED = 0.6; // pixels por milissegundo (um "tapa" rápido também fecha)

function resetDrag() {
  if (!dlg) return;
  dlg.classList.remove('is-dragging');
  dlg.style.removeProperty('transform');
  dlg.style.removeProperty('opacity');
  dlg.style.removeProperty('transition');
}

function initSwipeToClose() {
  let startY = 0, startX = 0, lastY = 0, lastT = 0, speed = 0, tracking = false, dragging = false;

  dlg.addEventListener('touchstart', (e) => {
    if (!matchMedia(MOBILE).matches || e.touches.length !== 1 || dlg.scrollTop > 0 || dlg.classList.contains('is-closing')) return;
    tracking = true; dragging = false;
    startY = lastY = e.touches[0].clientY; startX = e.touches[0].clientX; lastT = e.timeStamp; speed = 0;
  }, { passive: true });

  dlg.addEventListener('touchmove', (e) => {
    if (!tracking) return;
    const t = e.touches[0];
    const dy = t.clientY - startY;
    if (!dragging) {
      if (dlg.scrollTop > 0 || dy < -4) { tracking = false; return; } // é rolagem normal
      if (dy < 8 || dy < Math.abs(t.clientX - startX)) return; // ainda não é um arrasto para baixo
      dragging = true;
      dlg.classList.add('is-dragging');
      dlg.style.transition = 'none';
    }
    e.preventDefault(); // não deixa a página puxar para atualizar nem rolar junto
    const dt = Math.max(1, e.timeStamp - lastT);
    speed = (t.clientY - lastY) / dt;
    lastY = t.clientY; lastT = e.timeStamp;
    // Resistência leve: o modal acompanha o dedo, com um pouco de atraso.
    dlg.style.transform = `translate3d(0, ${Math.max(0, dy) * 0.9}px, 0)`;
  }, { passive: false });

  const end = (e) => {
    if (!tracking) return;
    tracking = false;
    if (!dragging) return;
    dragging = false;
    const dy = Math.max(0, lastY - startY);
    const close = e.type === 'touchend' && (dy > CLOSE_DISTANCE || speed > CLOSE_SPEED);
    dlg.classList.remove('is-dragging');
    if (!close) {
      // Solta antes do limite: volta ao lugar com a transição normal.
      dlg.style.removeProperty('transition');
      dlg.style.removeProperty('transform');
      return;
    }
    // Continua de onde o dedo soltou até fora da tela, só com transform (sem fade), e fecha de vez ao terminar.
    const ms = prefersReducedMotion() ? 0 : 210;
    dlg.style.transition = `transform ${ms}ms cubic-bezier(0.32, 0.72, 0, 1)`;
    dlg.style.transform = 'translate3d(0, 100%, 0)';
    dismissed = true;
    setTimeout(requestClose, ms);
  };
  dlg.addEventListener('touchend', end);
  dlg.addEventListener('touchcancel', end);
}

// ---------- Trocar de jogo: deslizar para os lados (celular), arrastar o banner (PC) e setas do teclado ----------
const SWIPE_DISTANCE = 60;

function initNavGestures() {
  // Toque: arrasto horizontal em qualquer parte do modal (o vertical continua sendo rolar/fechar).
  // O conteúdo acompanha o dedo com resistência (no máximo ~110 px), sem rolagem lateral e sem selecionar texto.
  let sx = 0, sy = 0, mode = '', dx = 0, frame = 0;
  const main = () => dlg.querySelector('.modal__main');
  const resist = (d) => Math.sign(d) * Math.min(Math.abs(d) * 0.5, 110);
  const paint = () => {
    frame = 0;
    const el = main();
    if (!el || mode !== 'x') return;
    const off = resist(dx);
    el.style.transform = `translate3d(${off}px, 0, 0)`; // só transform: opacidade num bloco alto forçaria redesenhar tudo a cada quadro
  };
  const clean = (el) => {
    dlg.classList.remove('is-swiping');
    if (!el) return;
    ['transition', 'transform', 'opacity', 'will-change'].forEach((p) => el.style.removeProperty(p));
  };
  dlg.addEventListener('touchstart', (e) => {
    mode = ''; dx = 0;
    if (e.target.closest?.('[data-no-swipe]')) return; // a faixa de capturas rola de lado sozinha
    if (e.touches.length !== 1 || navigating || siblings().list.length < 2) return;
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; mode = 'wait';
  }, { passive: true });
  dlg.addEventListener('touchmove', (e) => {
    if (!mode) return;
    dx = e.touches[0].clientX - sx;
    const dy = e.touches[0].clientY - sy;
    if (mode === 'wait') {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        mode = 'x';
        dlg.classList.add('is-swiping');
        getSelection()?.removeAllRanges();
        const el = main();
        if (el) { el.style.transition = 'none'; el.style.willChange = 'transform'; }
      } else { mode = ''; return; }
    }
    if (mode === 'x' && !frame) frame = requestAnimationFrame(paint);
  }, { passive: true });
  const endTouch = (e) => {
    const was = mode; mode = '';
    cancelAnimationFrame(frame); frame = 0;
    if (was !== 'x') return;
    const el = main();
    const off = resist(dx);
    if (e.type === 'touchend' && Math.abs(dx) > SWIPE_DISTANCE) {
      clean(el); // a animação de saída começa exatamente de onde o dedo soltou
      go(dx < 0 ? 1 : -1, off);
    } else if (el) {
      el.style.transition = 'transform 220ms cubic-bezier(0.23, 1, 0.32, 1), opacity 220ms';
      el.style.transform = 'translate3d(0, 0, 0)';
      el.style.opacity = '1';
      setTimeout(() => clean(el), 240);
    } else clean(el);
  };
  dlg.addEventListener('touchend', endTouch);
  dlg.addEventListener('touchcancel', endTouch);
  dlg.addEventListener('selectstart', (e) => { if (mode === 'x') e.preventDefault(); });

  // Mouse: arrastar a imagem grande do topo (o texto do banner não é selecionável, então o arrasto não seleciona nada).
  let down = null, mdx = 0, moved = false;
  const banner = () => dlg.querySelector('.modal__banner');
  const layers = () => dlg.querySelectorAll('.modal__banner > img, .modal__banner > .art');
  dlg.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !e.target.closest('.modal__banner') || e.target.closest('button') || siblings().list.length < 2) return;
    down = e.clientX; mdx = 0; moved = false;
    banner().setPointerCapture(e.pointerId);
    banner().classList.add('is-grabbing');
  });
  dlg.addEventListener('pointermove', (e) => {
    if (down == null) return;
    mdx = e.clientX - down;
    if (Math.abs(mdx) > 4) moved = true;
    // A imagem só dá um leve puxão (no máximo 22 px) e fica dentro do banner; o arrasto longo só decide a troca.
    const pull = Math.sign(mdx) * Math.min(Math.abs(mdx) * 0.12, 22);
    layers().forEach((el) => { el.style.transition = 'none'; el.style.transform = `translate3d(${pull}px, 0, 0) scale(1.06)`; });
  });
  const endMouse = (e) => {
    if (down == null) return;
    const d = mdx; down = null;
    banner()?.classList.remove('is-grabbing');
    layers().forEach((el) => { el.style.removeProperty('transition'); el.style.removeProperty('transform'); });
    if (e.type === 'pointerup' && Math.abs(d) > SWIPE_DISTANCE) go(d < 0 ? 1 : -1);
  };
  dlg.addEventListener('pointerup', endMouse);
  dlg.addEventListener('pointercancel', endMouse);
  // Soltar o mouse depois de arrastar não pode contar como clique no fundo.
  dlg.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); moved = false; } }, true);

  document.addEventListener('keydown', (e) => {
    if (!dlg.open || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (/^(input|textarea|select)$/i.test(document.activeElement?.tagName || '')) return;
    e.preventDefault();
    go(e.key === 'ArrowRight' ? 1 : -1);
  });
}

export function initModal() {
  // (o gesto é ligado abaixo, depois de dlg existir)
  dlg = document.getElementById('modal');
  initSwipeToClose();
  initNavGestures();
  dlg.addEventListener('click', (e) => { if (e.target === dlg) requestClose(); });
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); requestClose(); });
  dlg.addEventListener('close', unpinPage);
  window.addEventListener('hashchange', syncFromHash);
  // Passou o mouse / focou / encostou o dedo num card: começa a baixar as imagens do jogo na hora.
  const warmFrom = (e) => {
    const m = e.target.closest?.('a[href^="#/jogo/"]')?.getAttribute('href').match(ROUTE);
    if (m) warmGame(state.games.find((x) => x.id === Number(m[1])) || state.wishlist.find((x) => x.id === Number(m[1])));
  };
  document.addEventListener('pointerover', warmFrom, { passive: true });
  document.addEventListener('focusin', warmFrom);
  document.addEventListener('touchstart', warmFrom, { passive: true });
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href^="#/jogo/"]');
    if (!a) return;
    const m = a.getAttribute('href').match(ROUTE);
    if (!m) return;
    e.preventDefault();
    openGame(Number(m[1]), a.querySelector('.card__media') || a);
  });
}

export function openFromLocation() {
  if (ROUTE.test(location.hash)) syncFromHash();
}

export const currentGameId = () => currentId;
